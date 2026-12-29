import { Injectable } from '@nestjs/common';
import { nearestCity, splitAddress } from '@freight/map-data';
import { and, eq, ilike, inArray, isNull, or, sql, SQL } from 'drizzle-orm';
import { type Actor, isStaff } from '../common/access';
import { AppError } from '../common/errors';
import { bookingNo, packageCode } from '../common/numbers';
import { Database, Db, Tx } from '../db';
import { contains } from '../companies/companies';
import { bookingCarriers, bookingGroups, bookingItems, bookings, bookingStops, bookingVisibility, carrierGroups, cities, companies, drivers, locations, offers, orderEvents, orders, orderStops, packages, products, vehicles } from '../db/schema';
import { logActivity } from '../notifications/messenger';
import { notify } from '../notifications/notify';
import { canAccept, canSee } from './visibility';
import { PricingService } from '../pricing/pricing.service';
import { readSettings } from '../settings/settings';

/** A saved place (`locationId`, used by the file import), or any address with its point on the map. */
export type NewStop = { kind: 'pickup' | 'delivery'; locationId?: string; address?: string; lat?: number; lng?: number; receiverName?: string; receiverPhone?: string };
export type NewBooking = {
  stops: NewStop[];
  vehicleType: (typeof bookings.$inferInsert)['vehicleType']; vehicleCount: number;
  goodsDescription: string; weightKg: number; notes?: string; isUrgent: boolean;
  pickupAt: string; closesAt: string; deliverBy?: string;
  visibility: (typeof bookingVisibility.enumValues)[number]; carrierIds: string[]; groupIds: string[];
  /** `pickup` and `delivery` count the stops of the booking from 1. They may be left out when there is only one of that kind. */
  items: { vehicleNo: number; productId: string; quantity: number; pickup?: number; delivery?: number }[];
};
type Item = Awaited<ReturnType<BookingsService['readItems']>>[number];
export const MAX_PACKAGES = 500;
type Booking = typeof bookings.$inferSelect;

@Injectable()
export class BookingsService {
  constructor(private db: Db, private pricing: PricingService) {}

  async create(actor: Actor, input: NewBooking) {
    const id = await this.db.tx((tx) => this.createIn(tx, actor, input));
    return this.get(actor, id);
  }

  /** The booking, its price, its orders and its packages are saved together or not at all. */
  async createIn(tx: Tx, actor: Actor, input: NewBooking) {
    const shipperId = actor.companyId!;
    const pickupAt = new Date(input.pickupAt), closesAt = new Date(input.closesAt);
    if (pickupAt <= new Date()) wrong('pickupAt', 'This time has passed');
    if (closesAt <= new Date()) wrong('closesAt', 'This time has passed');
    if (closesAt > pickupAt) wrong('closesAt', 'The booking must close before pickup');
    const deliverBy = input.deliverBy ? new Date(input.deliverBy) : null;
    if (deliverBy && deliverBy <= pickupAt) wrong('deliverBy', 'Delivery must be after pickup');

    const stops = await this.readStops(tx, shipperId, input.stops);
    const items = await this.readItems(tx, shipperId, input);
    const price = await this.pricing.quote(stops, input.vehicleCount, tx);
    const [booking] = await tx.insert(bookings).values({
      shipperId, createdBy: actor.id, status: price ? 'open' : 'needs_price', visibility: input.visibility,
      vehicleType: input.vehicleType, vehicleCount: input.vehicleCount, goodsDescription: input.goodsDescription, weightKg: input.weightKg,
      notes: input.notes, isUrgent: input.isUrgent, pickupAt, closesAt, deliverBy, ...price,
    }).returning();
    const bookingId = booking!.id;
    await tx.insert(bookingStops).values(stops.map((s) => ({ ...s, bookingId })));
    if (items.length) await tx.insert(bookingItems).values(items.map((i) => ({ ...i, bookingId })));
    if (input.visibility === 'chosen') await this.saveChosen(tx, bookingId, input.carrierIds);
    if (input.visibility === 'groups') await this.saveGroups(tx, shipperId, bookingId, input.groupIds);
    if (!price) await notify(tx, { staff: 'pricing:write' }, { type: 'booking_needs_price', entity: 'booking', entityId: bookingId, data: { booking: bookingNo(booking!.number) } });

    const used = new Set<number>();
    for (let vehicleNo = 1; vehicleNo <= input.vehicleCount; vehicleNo++) {
      const pieces = this.piecesOf(vehicleNo, input, stops, items);
      const seqs = [...new Set(pieces.flatMap((p) => [p.pickupSeq, p.deliverySeq]))].sort((a, b) => a - b);
      seqs.forEach((s) => used.add(s));
      const [order] = await tx.insert(orders).values({ bookingId, vehicleNo, shipperId }).returning();
      // A truck visits only the stops where it loads or unloads something.
      const saved = await tx.insert(orderStops).values(seqs.map((seq, n) => ({ ...stops[seq - 1]!, orderId: order!.id, seq: n + 1 }))).returning();
      const stopId = (seq: number) => saved.find((s) => s.seq === seqs.indexOf(seq) + 1)!.id;
      await tx.insert(packages).values(pieces.map((p, n) => ({ orderId: order!.id, pickupStopId: stopId(p.pickupSeq), stopId: stopId(p.deliverySeq), pieceNo: n + 1, code: packageCode(order!.number, n + 1), sku: p.sku, nameEn: p.nameEn, nameAr: p.nameAr })));
      await tx.insert(orderEvents).values({ orderId: order!.id, type: 'created', actorId: actor.id });
    }
    const unused = stops.findIndex((s) => !used.has(s.seq));
    if (unused >= 0) wrong(`stops.${unused}`, 'Nothing is loaded or unloaded at this stop');
    return bookingId;
  }

  /** The packages of one truck. A load without products is still one thing to scan at every delivery. */
  private piecesOf(vehicleNo: number, input: NewBooking, stops: { seq: number; kind: 'pickup' | 'delivery' }[], items: Item[]) {
    const load = items.filter((i) => i.vehicleNo === vehicleNo);
    if (load.length) return load.flatMap((i) => Array.from({ length: i.quantity }, () => i));
    const pickups = stops.filter((s) => s.kind === 'pickup');
    if (pickups.length > 1) wrong('items', `Say which products vehicle ${vehicleNo} loads at each pickup`);
    return stops.filter((s) => s.kind === 'delivery').map((d) => ({ sku: 'LOAD', nameEn: input.goodsDescription, nameAr: input.goodsDescription, pickupSeq: pickups[0]!.seq, deliverySeq: d.seq }));
  }

  /** Staff price a booking whose route has no rate. */
  async setPrice(actor: Actor, id: string, ratePerVehicle: number) {
    await this.db.tx(async (tx) => {
      const [b] = await tx.select().from(bookings).where(eq(bookings.id, id)).for('update');
      if (!b) throw new AppError('not_found');
      if (b.status !== 'needs_price') throw new AppError('wrong_step');
      const price = await this.pricing.priceFrom(ratePerVehicle, b.vehicleCount, tx);
      await tx.update(bookings).set({ ...price, status: 'open' }).where(eq(bookings.id, id));
      await notify(tx, { companyId: b.shipperId }, { type: 'booking_priced', entity: 'booking', entityId: id, data: { booking: bookingNo(b.number) } });
      await logActivity(tx, actor.id, 'booking_priced', 'booking', id, { ratePerVehicle });
    });
    return this.get(actor, id);
  }

  /** PostgreSQL lets only one carrier change an open booking. Everybody else sees "Already taken". */
  async accept(actor: Actor, id: string) {
    const carrierId = actor.companyId!;
    await this.db.tx(async (tx) => {
      const [won] = await tx.update(bookings).set({ status: 'accepted', carrierId, acceptedAt: sql`now()` })
        .where(and(eq(bookings.id, id), canAccept(carrierId))).returning();
      if (!won) {
        const [b] = await tx.select().from(bookings).where(and(eq(bookings.id, id), canSee(carrierId)));
        if (!b || b.status === 'needs_price') throw new AppError(isStaff(actor) ? 'not_for_carrier' : 'not_found');
        if (b.carrierId) throw new AppError('already_taken');
        throw new AppError('booking_closed');
      }
      await tx.insert(offers).values({ bookingId: id, carrierId, amountHalalas: won.carrierHalalas!, status: 'accepted', createdBy: actor.id });
      const list = await tx.update(orders).set({ carrierId }).where(eq(orders.bookingId, id)).returning({ id: orders.id });
      await tx.insert(orderEvents).values(list.map((o) => ({ orderId: o.id, type: 'carrier_accepted', actorId: actor.id })));
      await notify(tx, { companyId: won.shipperId }, { type: 'booking_accepted', entity: 'booking', entityId: id, data: { booking: bookingNo(won.number) } });
    });
    return this.get(actor, id);
  }

  /** The shipper may cancel until the first package is scanned, staff until the truck leaves. */
  async cancel(actor: Actor, id: string, reason: string) {
    await this.db.tx(async (tx) => {
      const [b] = await tx.select().from(bookings).where(and(eq(bookings.id, id), actor.group === 'staff' ? undefined : eq(bookings.shipperId, actor.companyId!))).for('update');
      if (!b) throw new AppError('not_found');
      if (b.status === 'cancelled' || b.status === 'completed') throw new AppError('wrong_step');
      const list = await tx.select().from(orders).where(eq(orders.bookingId, id)).for('update');
      const blocked = list.some((o) => actor.group === 'staff' ? !['created', 'assigned', 'driver_accepted', 'loading'].includes(o.status) : !['created', 'assigned', 'driver_accepted'].includes(o.status));
      if (blocked) throw new AppError('scan_started');
      await tx.update(orders).set({ status: 'cancelled', completedAt: sql`now()` }).where(eq(orders.bookingId, id));
      await tx.update(bookings).set({ status: 'cancelled', cancelledAt: sql`now()`, cancelReason: reason }).where(eq(bookings.id, id));
      await tx.insert(orderEvents).values(list.map((o) => ({ orderId: o.id, type: 'cancelled', actorId: actor.id, data: { reason } })));
      const told = { type: 'booking_cancelled' as const, entity: 'booking' as const, entityId: id, data: { booking: bookingNo(b.number), reason } };
      if (b.carrierId) await notify(tx, { companyId: b.carrierId }, told);
      if (actor.group === 'staff') await notify(tx, { companyId: b.shipperId }, told);
      await logActivity(tx, actor.id, 'booking_cancelled', 'booking', id, { reason });
    });
    return this.get(actor, id);
  }

  async get(actor: Actor, id: string) {
    const [b] = await this.db.q.select().from(bookings).where(and(eq(bookings.id, id), this.scope(actor)));
    if (!b) throw new AppError('not_found');
    const [stops, items, list, names] = await Promise.all([
      this.db.q.select().from(bookingStops).where(eq(bookingStops.bookingId, id)).orderBy(bookingStops.seq),
      this.db.q.select().from(bookingItems).where(eq(bookingItems.bookingId, id)).orderBy(bookingItems.vehicleNo, bookingItems.sku),
      this.db.q.select().from(orders).where(eq(orders.bookingId, id)).orderBy(orders.vehicleNo),
      this.names([b]),
    ]);
    // A carrier that is only browsing sees the route and the pay, not the receiver's phone or the orders.
    const browsing = actor.group === 'carrier' && b.carrierId !== actor.companyId;
    return {
      ...b, names, items, orders: browsing ? [] : list,
      stops: stops.map((s) => browsing ? { ...s, receiverName: null, receiverPhone: null } : s),
    };
  }

  /** One page with its number, how many bookings there are in all, and the trucks that already have a driver. */
  async list(actor: Actor, q: { page: number; limit: number; status?: Booking['status']; search?: string }) {
    const mine = actor.group === 'staff' ? undefined : actor.group === 'shipper' ? eq(bookings.shipperId, actor.companyId!) : eq(bookings.carrierId, actor.companyId!);
    const number = q.search && Number(/^(?:\D*)(\d{1,12})$/.exec(q.search)?.[1] ?? NaN);
    const found = q.search ? or(number ? eq(bookings.number, number) : undefined, ilike(bookings.goodsDescription, contains(q.search)),
      sql`exists (select 1 from booking_stops s where s.booking_id = ${bookings.id} and s.name ilike ${contains(q.search)})`) : undefined;
    const where = and(mine, q.status && eq(bookings.status, q.status), found);
    const [total, list] = await Promise.all([this.db.q.$count(bookings, where), this.rows(where, q.limit, (q.page - 1) * q.limit)]);
    const trucks = list.length ? await this.db.q.select({ bookingId: orders.bookingId, plate: vehicles.plate, driverName: drivers.fullName }).from(orders)
      .innerJoin(vehicles, eq(vehicles.id, orders.vehicleId)).innerJoin(drivers, eq(drivers.id, orders.driverId))
      .where(and(inArray(orders.bookingId, list.map((b) => b.id)), isNull(orders.parentId))).orderBy(orders.vehicleNo) : [];
    return { total, items: list.map((b) => ({ ...b, trucks: trucks.filter((x) => x.bookingId === b.id).map(({ plate, driverName }) => ({ plate, driverName })) })) };
  }

  async browse(actor: Actor, q: { cursor?: string; limit: number; vehicleType?: Booking['vehicleType']; fromCityId?: number; toCityId?: number }) {
    const city = (kind: 'pickup' | 'delivery', cityId?: number) => cityId ? sql`exists (select 1 from booking_stops s where s.booking_id = ${bookings.id} and s.kind = ${kind} and s.city_id = ${cityId})` : undefined;
    return this.rows(and(canAccept(actor.companyId!), q.cursor ? sql`${bookings.number} < ${Number(q.cursor) || 0}` : undefined,
      q.vehicleType && eq(bookings.vehicleType, q.vehicleType), city('pickup', q.fromCityId), city('delivery', q.toCityId)), q.limit + 1);
  }

  /** Addresses this shipper has used in a booking before, the newest first. Every typed word must be in the address, in any order. */
  async usedAddresses(shipperId: string, search: string) {
    const words = search.split(/[\s,،]+/).filter(Boolean).slice(0, 8);
    if (!words.length) return [];
    const { rows } = await this.db.q.execute<{ name: string; address: string; lat: number; lng: number; receiverName: string | null; receiverPhone: string | null }>(sql`
      select name, address, lat, lng, receiver_name as "receiverName", receiver_phone as "receiverPhone" from (
        select distinct on (lower(s.name), lower(s.address)) s.name, s.address, s.lat, s.lng, s.receiver_name, s.receiver_phone, b.number
        from booking_stops s join bookings b on b.id = s.booking_id
        where b.shipper_id = ${shipperId} and ${sql.join(words.map((w) => sql`s.name || ' ' || s.address ilike ${contains(w)}`), sql` and `)}
        order by lower(s.name), lower(s.address), b.number desc, s.seq desc) used
      order by number desc limit 8`);
    return rows;
  }

  // ----- helpers -----
  private async rows(where: SQL | undefined, limit: number, offset = 0) {
    const list = await this.db.q.select().from(bookings).where(where).orderBy(sql`${bookings.number} desc`).limit(limit).offset(offset);
    const ids = list.map((b) => b.id);
    const stops = ids.length ? await this.db.q.select({ bookingId: bookingStops.bookingId, kind: bookingStops.kind, cityId: bookingStops.cityId, name: bookingStops.name, address: bookingStops.address }).from(bookingStops).where(inArray(bookingStops.bookingId, ids)).orderBy(bookingStops.seq) : [];
    const names = await this.names(list);
    return list.map((b) => ({ ...b, names, stops: stops.filter((s) => s.bookingId === b.id).map(({ kind, cityId, name, address }) => ({ kind, cityId, name, address })) }));
  }

  private async names(list: Booking[]) {
    const ids = [...new Set(list.flatMap((b) => [b.shipperId, b.carrierId]).filter((x): x is string => !!x))];
    const found = ids.length ? await this.db.q.select({ id: companies.id, nameEn: companies.nameEn, nameAr: companies.nameAr }).from(companies).where(inArray(companies.id, ids)) : [];
    return new Map(found.map((c) => [c.id, c]));
  }

  private scope(actor: Actor): SQL | undefined {
    if (actor.group === 'staff') return undefined;
    if (actor.group === 'shipper') return eq(bookings.shipperId, actor.companyId!);
    return sql`(${bookings.carrierId} = ${actor.companyId} or ${canAccept(actor.companyId!)})`;
  }

  /** Copies the places and addresses into the booking, so a later change of a place does not change this booking. */
  private async readStops(tx: Tx, shipperId: string, list: NewStop[]) {
    if (list[0]?.kind !== 'pickup' || list.at(-1)?.kind !== 'delivery') wrong('stops', 'Start with a pickup and end with a delivery');
    const places = await tx.select().from(locations).where(and(eq(locations.companyId, shipperId), eq(locations.isActive, true),
      or(inArray(locations.id, list.flatMap((s) => s.locationId ?? [])), inArray(locations.lat, list.flatMap((s) => s.lat ?? [])))));
    const allCities = await tx.select().from(cities), { innerRadiusM: inner, outerRadiusM: outer } = await readSettings(tx);
    const stops = list.map((s, n) => {
      const own = { seq: n + 1, kind: s.kind, receiverName: s.receiverName ?? null, receiverPhone: s.receiverPhone ?? null };
      if (s.locationId) {
        const l = places.find((p) => p.id === s.locationId);
        if (!l) throw new AppError('not_found', { field: `stops.${n}.locationId` });
        return { ...own, locationId: l.id, name: l.name, address: l.address, cityId: l.cityId, lat: l.lat, lng: l.lng, innerRadiusM: l.innerRadiusM, outerRadiusM: l.outerRadiusM, polygon: l.polygon,
          receiverName: s.receiverName ?? l.contactName, receiverPhone: s.receiverPhone ?? l.contactPhone };
      }
      if (!s.address) wrong(`stops.${n}.address`, 'Write an address or choose it on the map');
      if (s.lat === undefined || s.lng === undefined) wrong(`stops.${n}.address`, 'Choose the point on the map');
      // A saved place on exactly this point keeps its own circles.
      const at = { lat: s.lat, lng: s.lng }, city = nearestCity(allCities, at)!, { innerRadiusM, outerRadiusM, polygon } = places.find((p) => p.lat === at.lat && p.lng === at.lng) ?? { innerRadiusM: inner, outerRadiusM: outer, polygon: null };
      return { ...own, ...at, ...splitAddress(s.address, city), locationId: null, cityId: city.id, innerRadiusM, outerRadiusM, polygon };
    });
    stops.forEach((s, n) => {
      const before = stops[n - 1], field = s.locationId ? 'locationId' : 'address';
      if (before && (s.locationId && before.locationId ? s.locationId === before.locationId : s.lat === before.lat && s.lng === before.lng)) wrong(`stops.${n}.${field}`, 'This is the same place as the stop before it');
      if (s.kind === 'delivery' && !(s.receiverName && s.receiverPhone)) wrong(`stops.${n}.${s.receiverName ? 'receiverPhone' : 'receiverName'}`, 'Who receives the goods here?');
    });
    return stops;
  }

  private async readItems(tx: Tx | Database, shipperId: string, input: NewBooking) {
    for (const [n, i] of input.items.entries()) if (i.vehicleNo > input.vehicleCount) wrong(`items.${n}.vehicleNo`, 'There are not that many vehicles');
    for (let v = 1; v <= input.vehicleCount; v++) {
      const total = input.items.filter((i) => i.vehicleNo === v).reduce((sum, i) => sum + i.quantity, 0);
      if (total > MAX_PACKAGES) wrong('items', `At most ${MAX_PACKAGES} packages per vehicle`);
    }
    if (!input.items.length) return [];
    const found = await tx.select().from(products).where(and(eq(products.companyId, shipperId), eq(products.isActive, true), inArray(products.id, input.items.map((i) => i.productId))));
    const byId = new Map(found.map((p) => [p.id, p]));
    const seqs = (kind: string) => input.stops.flatMap((s, n) => s.kind === kind ? [n + 1] : []);
    const at = (n: number, field: 'pickup' | 'delivery') => {
      const all = seqs(field), chosen = input.items[n]![field] ?? (all.length === 1 ? all[0]! : 0);
      if (!all.includes(chosen)) wrong(`items.${n}.${field}`, field === 'pickup' ? 'Choose the pickup stop of this product' : 'Choose the delivery stop of this product');
      return chosen;
    };
    return input.items.map((i, n) => {
      const p = byId.get(i.productId);
      if (!p) throw new AppError('not_found', { field: `items.${n}.productId` });
      const pickupSeq = at(n, 'pickup'), deliverySeq = at(n, 'delivery');
      if (deliverySeq < pickupSeq) wrong(`items.${n}.delivery`, 'The delivery must come after the pickup');
      return { vehicleNo: i.vehicleNo, quantity: i.quantity, productId: p.id, sku: p.sku, nameEn: p.nameEn, nameAr: p.nameAr, unitPriceHalalas: p.unitPriceHalalas, pickupSeq, deliverySeq };
    });
  }

  private async saveGroups(tx: Tx, shipperId: string, bookingId: string, groupIds: string[]) {
    const ids = [...new Set(groupIds)];
    if (!ids.length) wrong('groupIds', 'Choose at least one group');
    const found = await tx.select({ id: carrierGroups.id }).from(carrierGroups).where(and(inArray(carrierGroups.id, ids), eq(carrierGroups.shipperId, shipperId)));
    if (found.length !== ids.length) throw new AppError('not_found', { field: 'groupIds' });
    await tx.insert(bookingGroups).values(ids.map((groupId) => ({ bookingId, groupId })));
  }

  private async saveChosen(tx: Tx, bookingId: string, carrierIds: string[]) {
    const ids = [...new Set(carrierIds)];
    if (!ids.length) wrong('carrierIds', 'Choose at least one carrier');
    const found = await tx.select({ id: companies.id }).from(companies).where(and(inArray(companies.id, ids), eq(companies.kind, 'carrier'), eq(companies.status, 'approved')));
    if (found.length !== ids.length) throw new AppError('not_found', { field: 'carrierIds' });
    await tx.insert(bookingCarriers).values(ids.map((carrierId) => ({ bookingId, carrierId })));
  }
}
function wrong(field: string, problem: string): never { throw new AppError('validation', [{ field, problem }]); }
