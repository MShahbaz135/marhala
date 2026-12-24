import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, ilike, inArray, or, sql, SQL } from 'drizzle-orm';
import type { Actor } from '../common/access';
import { AppError, pgCode, pgConstraint, toErrorBody } from '../common/errors';
import { orderNo, packageCode, todayInRiyadh } from '../common/numbers';
import { Database, Db, Tx } from '../db';
import { contains } from '../companies/companies';
import { bookings, companies, drivers, exceptionReasons, invoices, lastPositions, orderEvents, orders, orderStops, packages, packageScans, proofs, stopAttempts, tripEvents, vehicles } from '../db/schema';
import { FilesService } from '../files/files';
import { logActivity, Messenger } from '../notifications/messenger';
import { notify } from '../notifications/notify';
import { PricingService } from '../pricing/pricing.service';
import { readSettings } from '../settings/settings';
import { placeOf } from '../tracking/geo';
import { publish } from '../tracking/live-message';
import { currentEvent } from './current-event';
import { ACTIVE, finalStatus, isFinished, mustStep, OrderStatus } from './steps';

export type Scan = {
  clientKey: string; code: string; stage: 'pickup' | 'delivery'; reasonCode?: string; note?: string; photoId?: string;
  method: 'camera' | 'manual'; lat: number; lng: number; scannedAt: string;
};
export type Completion = { photoIds: string[]; signatureId?: string; receivedBy?: string; lat: number; lng: number; completedAt: string };
export type Failure = { clientKey: string; reasonCode: string; note?: string; photoId?: string; lat: number; lng: number; occurredAt: string };
type Order = typeof orders.$inferSelect;
type Stop = typeof orderStops.$inferSelect;
type Pack = typeof packages.$inferSelect;

@Injectable()
export class OrdersService {
  constructor(private db: Db, private files: FilesService, private messenger: Messenger, private pricing: PricingService) {}

  scope(actor: Actor): SQL | undefined {
    if (actor.group === 'staff') return undefined;
    if (actor.group === 'driver') return eq(orders.driverId, actor.driverId!);
    return eq(actor.group === 'shipper' ? orders.shipperId : orders.carrierId, actor.companyId!);
  }
  /** Somebody else's order answers "not found", so its existence is not revealed. */
  async mustSee(actor: Actor, id: string, db: Database | Tx = this.db.q): Promise<Order> {
    const [order] = await db.select().from(orders).where(and(eq(orders.id, id), this.scope(actor)));
    if (!order) throw new AppError('not_found');
    return order;
  }

  // ----- Carrier -----
  async assign(actor: Actor, orderId: string, driverId: string, vehicleId: string) {
    await this.db.tx(async (tx) => {
      const { order, booking } = await this.lock(tx, orderId, eq(orders.carrierId, actor.companyId!));
      mustStep(order.status, 'assigned');
      const [driver] = await tx.select().from(drivers).where(and(eq(drivers.id, driverId), eq(drivers.companyId, actor.companyId!)));
      const [vehicle] = await tx.select().from(vehicles).where(and(eq(vehicles.id, vehicleId), eq(vehicles.companyId, actor.companyId!)));
      if (!driver || !vehicle) throw new AppError('not_found', { field: driver ? 'vehicleId' : 'driverId' });
      if (!driver.isActive || !vehicle.isActive) throw new AppError('not_available', { field: driver.isActive ? 'vehicleId' : 'driverId' });
      if (vehicle.type !== booking.vehicleType || vehicle.capacityKg < booking.weightKg) throw new AppError('not_available', { field: 'vehicleId', problem: 'Wrong type or too small' });
      const today = todayInRiyadh();
      if (driver.licenseExpiresOn < today || vehicle.registrationExpiresOn < today) throw new AppError('document_expired', { field: driver.licenseExpiresOn < today ? 'driverId' : 'vehicleId' });
      await tx.update(orders).set({ driverId, vehicleId, status: 'assigned', acceptedAt: null }).where(eq(orders.id, orderId));
      await this.event(tx, orderId, order.driverId ? 'reassigned' : 'assigned', actor.id, { driver: driver.fullName, plate: vehicle.plate });
      await notify(tx, { userId: driver.userId }, { type: 'order_assigned', entity: 'order', entityId: orderId, data: { order: orderNo(order.number) } });
      await this.messenger.send(tx, { channel: 'push', to: driver.phone, locale: await this.localeOf(tx, driver.userId), template: 'driver_assigned', values: { order: orderNo(order.number) } });
    });
    await this.changed(orderId);
    return this.detail(actor, orderId);
  }

  // ----- Driver -----
  async accept(actor: Actor, orderId: string) {
    try {
      await this.db.tx(async (tx) => {
        const { order } = await this.lock(tx, orderId, eq(orders.driverId, actor.driverId!));
        mustStep(order.status, 'driver_accepted');
        // Locked, so the carrier cannot switch off the driver or truck in the same moment.
        const [driver] = await tx.select().from(drivers).where(and(eq(drivers.id, actor.driverId!), eq(drivers.isActive, true))).for('update');
        const [vehicle] = await tx.select().from(vehicles).where(and(eq(vehicles.id, order.vehicleId!), eq(vehicles.isActive, true))).for('update');
        if (!driver || !vehicle) throw new AppError('not_available', { field: driver ? 'vehicleId' : 'driverId' });
        await tx.update(orders).set({ status: 'driver_accepted', acceptedAt: sql`now()` }).where(eq(orders.id, orderId));
        await this.event(tx, orderId, 'driver_accepted', actor.id);
      });
    } catch (e) {
      if (pgConstraint(e) === 'orders_one_active_per_driver') throw new AppError('driver_busy');
      if (pgConstraint(e) === 'orders_one_active_per_vehicle') throw new AppError('not_available', { field: 'vehicleId' });
      throw e;
    }
    await this.changed(orderId);
    return this.detail(actor, orderId);
  }

  async decline(actor: Actor, orderId: string, reason: string) {
    await this.db.tx(async (tx) => {
      const { order } = await this.lock(tx, orderId, eq(orders.driverId, actor.driverId!));
      mustStep(order.status, 'created');
      await tx.update(orders).set({ status: 'created', driverId: null, vehicleId: null }).where(eq(orders.id, orderId));
      await this.event(tx, orderId, 'driver_declined', actor.id, { reason });
      await notify(tx, { companyId: order.carrierId! }, { type: 'driver_declined', entity: 'order', entityId: orderId, data: { order: orderNo(order.number), reason } });
    });
    await this.changed(orderId);
  }

  /** The phone may send many scans after being offline. Each one succeeds or fails alone, and a repeat counts once. */
  async scan(actor: Actor, orderId: string, scans: Scan[]) {
    await this.mustSee(actor, orderId);
    const results: { clientKey: string; result: 'saved' | 'repeated' | 'refused'; error: { code: string; message: string } | null }[] = [];
    for (const s of scans) {
      try {
        results.push({ clientKey: s.clientKey, result: await this.db.tx((tx) => this.scanOne(tx, actor, orderId, s)), error: null });
      } catch (e) {
        if (!(e instanceof AppError) && pgCode(e) !== '23505') throw e;
        const { code, message } = toErrorBody(e, actor.locale).body;
        results.push({ clientKey: s.clientKey, result: 'refused', error: { code, message } });
      }
    }
    if (results.some((r) => r.result === 'saved')) await this.changed(orderId);
    return results;
  }

  private async scanOne(tx: Tx, actor: Actor, orderId: string, s: Scan): Promise<'saved' | 'repeated'> {
    const { order } = await this.lock(tx, orderId, eq(orders.driverId, actor.driverId!));
    const [seen] = await tx.select({ id: packageScans.id }).from(packageScans).where(and(eq(packageScans.clientKey, s.clientKey), eq(packageScans.orderId, orderId)));
    if (seen) return 'repeated';
    if (s.stage === 'pickup' ? !ACTIVE.includes(order.status) : order.status !== 'in_transit') throw new AppError('wrong_step');

    const code = s.code.trim().toUpperCase();
    const [pack] = await tx.select().from(packages).where(and(eq(packages.orderId, orderId), or(eq(packages.code, code), eq(packages.printedCode, code))));
    if (!pack) throw new AppError('not_found', { field: 'code' });
    if (s.stage === 'delivery' && pack.pickupStatus !== 'loaded') throw new AppError('wrong_step', { problem: 'This package was not loaded' });
    const [stop] = await tx.select().from(orderStops).where(eq(orderStops.id, s.stage === 'pickup' ? pack.pickupStopId : pack.stopId));
    if (stop!.status !== 'pending') throw new AppError('wrong_step');
    this.mustBeAt(stop!, s);

    let status = s.stage === 'pickup' ? 'loaded' : 'delivered';
    if (s.reasonCode) {
      const [reason] = await tx.select().from(exceptionReasons).where(and(eq(exceptionReasons.code, s.reasonCode), eq(exceptionReasons.stage, s.stage)));
      if (!reason) throw new AppError('not_found', { field: 'reasonCode' });
      if (reason.requiresPhoto && !s.photoId) throw new AppError('photo_required');
      if (reason.requiresNote && !s.note) throw new AppError('note_required');
      status = reason.resultStatus;
    }
    if (s.photoId) await this.files.mustOwn(tx, actor, [s.photoId]);

    const scannedAt = this.phoneTime(s.scannedAt);
    await tx.insert(packageScans).values({ ...s, reasonCode: s.reasonCode, orderId, packageId: pack.id, scannedBy: actor.id, scannedAt });
    if (!stop!.arrivedAt) await tx.update(orderStops).set({ arrivedAt: scannedAt }).where(eq(orderStops.id, stop!.id)); // also true without GPS
    await tx.update(packages).set(s.stage === 'pickup'
      ? { pickupStatus: status as 'loaded', pickupReason: s.reasonCode ?? null }
      : { deliveryStatus: status as 'delivered', deliveryReason: s.reasonCode ?? null }).where(eq(packages.id, pack.id));
    if (order.status === 'driver_accepted') {
      mustStep(order.status, 'loading');
      await tx.update(orders).set({ status: 'loading' }).where(eq(orders.id, orderId));
      await tx.update(bookings).set({ status: 'in_progress' }).where(eq(bookings.id, order.bookingId));
      await this.event(tx, orderId, 'loading_started', actor.id, {}, scannedAt);
    }
    return 'saved';
  }

  /** Closing the first pickup sends the truck on its way. Closing the last stop finishes the order. Sending it twice is safe. */
  async completeStop(actor: Actor, stopId: string, c: Completion) {
    const orderId = await this.orderOfStop(actor, stopId);
    await this.db.tx(async (tx) => {
      const { order } = await this.lock(tx, orderId, eq(orders.driverId, actor.driverId!));
      const [stop] = await tx.select().from(orderStops).where(eq(orderStops.id, stopId));
      if (stop!.status === 'completed') return;
      if (stop!.status !== 'pending' || !(stop!.kind === 'pickup' ? ['loading', 'in_transit'] : ['in_transit']).includes(order.status)) throw new AppError('wrong_step');
      this.mustBeAt(stop!, c);
      if (!c.photoIds.length) throw new AppError('photo_required');
      if (stop!.kind === 'delivery' && (!c.signatureId || !c.receivedBy)) throw new AppError('validation', [{ field: c.signatureId ? 'receivedBy' : 'signatureId', problem: 'Required for a delivery' }]);
      await this.files.mustOwn(tx, actor, [...c.photoIds, ...(c.signatureId ? [c.signatureId] : [])]);

      const list = await tx.select().from(packages).where(eq(packages.orderId, orderId));
      const open = stop!.kind === 'pickup' ? list.filter((p) => p.pickupStopId === stopId && p.pickupStatus === 'pending').length
        : list.filter((p) => p.stopId === stopId && p.pickupStatus !== 'not_loaded' && p.deliveryStatus === 'pending').length;
      if (open) throw new AppError('packages_open', { open });

      const completedAt = this.phoneTime(c.completedAt);
      await tx.update(orderStops).set({ status: 'completed', completedAt, arrivedAt: sql`coalesce(${orderStops.arrivedAt}, ${completedAt.toISOString()})`, receivedBy: c.receivedBy }).where(eq(orderStops.id, stopId));
      const proof = (fileId: string, kind: 'photo' | 'signature') => ({ orderId, stopId, kind, fileId, lat: c.lat, lng: c.lng });
      await tx.insert(proofs).values([...c.photoIds.map((f) => proof(f, 'photo')), ...(c.signatureId ? [proof(c.signatureId, 'signature')] : [])]);

      if (stop!.kind === 'pickup') {
        await this.event(tx, orderId, 'left_pickup', actor.id, { stopId, stop: stop!.name }, completedAt);
        await this.skipEmptyStops(tx, orderId, list);
        if (order.status === 'loading') {
          mustStep(order.status, 'in_transit');
          await tx.update(orders).set({ status: 'in_transit' }).where(eq(orders.id, orderId));
          await this.tellShipper(tx, order, 'trip_started');
        }
        await this.finishWhenDone(tx, actor, { ...order, status: 'in_transit' }, completedAt); // when nothing was loaded for the last deliveries
        return;
      }
      await this.event(tx, orderId, 'stop_delivered', actor.id, { stopId, stop: stop!.name, receivedBy: c.receivedBy }, completedAt);
      const finished = await this.finishWhenDone(tx, actor, { ...order, status: 'in_transit' }, completedAt);
      if (!finished) await this.tellShipper(tx, order, 'stop_done', { stop: stop!.name });
    });
    await this.changed(orderId);
    return this.detail(actor, orderId);
  }

  /** The driver is at the stop, but nothing can be delivered. He tries again later, or the goods go back after the last attempt. */
  async failStop(actor: Actor, stopId: string, f: Failure) {
    const orderId = await this.orderOfStop(actor, stopId);
    await this.db.tx(async (tx) => {
      const { order } = await this.lock(tx, orderId, eq(orders.driverId, actor.driverId!));
      const [seen] = await tx.select({ id: stopAttempts.id }).from(stopAttempts).where(and(eq(stopAttempts.clientKey, f.clientKey), eq(stopAttempts.orderId, orderId)));
      if (seen) return;
      const [stop] = await tx.select().from(orderStops).where(eq(orderStops.id, stopId));
      if (stop!.kind !== 'delivery' || stop!.status !== 'pending' || order.status !== 'in_transit') throw new AppError('wrong_step');
      if (placeOf(f, stop!) === 'outside') throw new AppError('outside_geofence', { stop: stop!.name });
      const [reason] = await tx.select().from(exceptionReasons).where(and(eq(exceptionReasons.code, f.reasonCode), eq(exceptionReasons.stage, 'stop')));
      if (!reason) throw new AppError('not_found', { field: 'reasonCode' });
      if (reason.requiresPhoto && !f.photoId) throw new AppError('photo_required');
      if (reason.requiresNote && !f.note) throw new AppError('note_required');
      if (f.photoId) await this.files.mustOwn(tx, actor, [f.photoId]);
      const here = await tx.select().from(packages).where(eq(packages.stopId, stopId));
      if (here.some((p) => p.pickupStatus === 'pending')) throw new AppError('wrong_step', { problem: 'Load the goods for this stop first' });
      if (here.some((p) => p.deliveryStatus !== 'pending')) throw new AppError('wrong_step', { problem: 'Some packages are scanned here already. Give each other package its own reason' });

      const occurredAt = this.phoneTime(f.occurredAt), attemptNo = stop!.failedAttempts + 1;
      await tx.insert(stopAttempts).values({ clientKey: f.clientKey, orderId, stopId, attemptNo, reasonCode: f.reasonCode, note: f.note, photoId: f.photoId, lat: f.lat, lng: f.lng, occurredAt });
      // Goods that are already on their way back have nowhere else to go, so a return is tried as often as needed.
      const { maxAttempts } = await readSettings(tx);
      const last = order.kind === 'delivery' && (reason.isFinal || attemptNo >= maxAttempts);
      await tx.update(orderStops).set({ failedAttempts: attemptNo, arrivedAt: null, ...(last && { status: 'failed' as const, completedAt: occurredAt }) }).where(eq(orderStops.id, stopId));
      const told = { stopId, stop: stop!.name, reason: f.reasonCode, note: f.note, attempt: attemptNo, last };
      await this.event(tx, orderId, 'stop_failed', actor.id, told, occurredAt);
      for (const companyId of [order.shipperId, order.carrierId!]) await notify(tx, { companyId }, { type: 'stop_failed', entity: 'order', entityId: orderId, data: { order: orderNo(order.number), ...told } });
      if (!last) return;
      await tx.update(packages).set({ deliveryStatus: 'undelivered', deliveryReason: f.reasonCode }).where(and(eq(packages.stopId, stopId), eq(packages.pickupStatus, 'loaded')));
      await this.finishWhenDone(tx, actor, order, occurredAt);
    });
    await this.changed(orderId);
    return this.detail(actor, orderId);
  }

  /** When nothing was loaded for a delivery stop, the truck does not go there. */
  private async skipEmptyStops(tx: Tx, orderId: string, list: Pack[]) {
    if (list.every((p) => p.pickupStatus === 'not_loaded')) throw new AppError('wrong_step', { problem: 'Nothing is loaded. Ask staff to cancel the booking' });
    const needed = new Set(list.filter((p) => p.pickupStatus !== 'not_loaded').map((p) => p.stopId));
    const empty = [...new Set(list.map((p) => p.stopId))].filter((id) => !needed.has(id));
    if (empty.length) await tx.update(orderStops).set({ status: 'skipped' }).where(and(inArray(orderStops.id, empty), eq(orderStops.status, 'pending')));
  }

  /** After the last stop: the final status, one return order for everything that must go back, and the invoice. */
  private async finishWhenDone(tx: Tx, actor: Actor, order: Order, completedAt: Date): Promise<boolean> {
    const stops = await tx.select().from(orderStops).where(eq(orderStops.orderId, order.id)).orderBy(orderStops.seq);
    if (stops.some((s) => s.status === 'pending')) return false;
    const list = await tx.select().from(packages).where(eq(packages.orderId, order.id)).orderBy(packages.pieceNo);
    const status = finalStatus(list.length, list.filter((p) => p.deliveryStatus === 'delivered').length);
    mustStep(order.status, status);
    await tx.update(orders).set({ status, completedAt }).where(eq(orders.id, order.id));
    await this.event(tx, order.id, status, actor.id, {}, completedAt);

    if (order.kind === 'delivery') {
      const goesBack = new Set((await this.reasons(tx)).filter((r) => r.goesBack).map((r) => r.code));
      const back = list.filter((p) => p.pickupStatus === 'loaded' && p.deliveryStatus !== 'delivered' && goesBack.has(p.deliveryReason ?? ''));
      if (back.length) await this.createReturn(tx, actor, order, stops, back, completedAt);
    }
    const [shipper] = await tx.select().from(companies).where(eq(companies.id, order.shipperId));
    await this.tellShipper(tx, order, 'order_finished', { status });
    await this.messenger.send(tx, { channel: 'email', to: shipper!.email, locale: 'en', template: 'order_finished', values: { order: orderNo(order.number), status: status.replaceAll('_', ' ') } });
    const rest = await tx.select({ status: orders.status }).from(orders).where(eq(orders.bookingId, order.bookingId));
    if (rest.every((o) => isFinished(o.status))) await this.closeBooking(tx, order.bookingId);
    if (order.kind === 'return') await this.invoiceReturn(tx, { ...order, completedAt });
    return true;
  }

  /** The goods are still on the truck, so the return starts at once, with the same driver and truck, and nothing is loaded again. */
  private async createReturn(tx: Tx, actor: Actor, order: Order, stops: Stop[], back: Pack[], startedAt: Date) {
    const lastStop = stops.filter((s) => s.kind === 'delivery' && s.status !== 'skipped').sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime())[0]!;
    const homes = stops.filter((s) => s.kind === 'pickup' && back.some((p) => p.pickupStopId === s.id));
    const [ret] = await tx.insert(orders).values({
      kind: 'return', parentId: order.id, bookingId: order.bookingId, vehicleNo: order.vehicleNo, shipperId: order.shipperId, carrierId: order.carrierId, driverId: order.driverId, vehicleId: order.vehicleId,
      status: 'in_transit', acceptedAt: startedAt,
    }).returning();
    const copy = (s: Stop, seq: number, kind: 'pickup' | 'delivery') => ({
      orderId: ret!.id, seq, kind, locationId: s.locationId, name: s.name, address: s.address, cityId: s.cityId, lat: s.lat, lng: s.lng,
      innerRadiusM: s.innerRadiusM, outerRadiusM: s.outerRadiusM, polygon: s.polygon, receiverName: s.receiverName, receiverPhone: s.receiverPhone,
    });
    const [start, ...ends] = await tx.insert(orderStops).values([
      { ...copy(lastStop, 1, 'pickup'), status: 'completed' as const, arrivedAt: startedAt, completedAt: startedAt },
      ...homes.map((s, n) => copy(s, n + 2, 'delivery')),
    ]).returning();
    await tx.insert(packages).values(back.map((p, n) => ({
      orderId: ret!.id, pickupStopId: start!.id, stopId: ends[homes.findIndex((h) => h.id === p.pickupStopId)]!.id, pieceNo: n + 1, code: packageCode(ret!.number, n + 1), printedCode: p.printedCode ?? p.code,
      sku: p.sku, nameEn: p.nameEn, nameAr: p.nameAr, pickupStatus: 'loaded' as const,
    })));
    const told = { order: orderNo(order.number), returnOrder: orderNo(ret!.number), packages: back.length };
    await this.event(tx, order.id, 'return_created', actor.id, { ...told, returnId: ret!.id }, startedAt);
    await this.event(tx, ret!.id, 'created', actor.id, { ...told, parentId: order.id }, startedAt);
    for (const companyId of [order.shipperId, order.carrierId!]) await notify(tx, { companyId }, { type: 'return_created', entity: 'order', entityId: ret!.id, data: told });
  }

  private async closeBooking(tx: Tx, bookingId: string) {
    const [b] = await tx.update(bookings).set({ status: 'completed' }).where(eq(bookings.id, bookingId)).returning();
    if (b!.totalHalalas === null) return;
    await tx.insert(invoices).values({ bookingId, shipperId: b!.shipperId, carrierId: b!.carrierId!, carrierHalalas: b!.carrierHalalas!, marginHalalas: b!.marginHalalas!, vatHalalas: b!.vatHalalas!, totalHalalas: b!.totalHalalas }).onConflictDoNothing();
  }

  /** A return costs nothing until staff give it a price. The invoice waits until the goods are back. */
  async priceReturn(actor: Actor, orderId: string, carrierHalalas: number) {
    await this.db.tx(async (tx) => {
      const { order } = await this.lock(tx, orderId, sql`true`);
      const [billed] = await tx.select({ id: invoices.id }).from(invoices).where(eq(invoices.orderId, orderId));
      if (order.kind !== 'return' || billed) throw new AppError('wrong_step');
      const p = await this.pricing.priceFrom(carrierHalalas, 1, tx);
      const [saved] = await tx.update(orders).set({ returnCarrierHalalas: p.carrierHalalas, returnMarginHalalas: p.marginHalalas, returnVatHalalas: p.vatHalalas, returnTotalHalalas: p.totalHalalas }).where(eq(orders.id, orderId)).returning();
      await logActivity(tx, actor.id, 'return_priced', 'order', orderId, { carrierHalalas });
      for (const companyId of [order.shipperId, order.carrierId!]) await notify(tx, { companyId }, { type: 'return_priced', entity: 'order', entityId: orderId, data: { order: orderNo(order.number) } });
      if (isFinished(order.status)) await this.invoiceReturn(tx, saved!);
    });
    return this.detail(actor, orderId);
  }
  private async invoiceReturn(tx: Tx, o: Order) {
    if (o.returnTotalHalalas === null) return;
    await tx.insert(invoices).values({ kind: 'return', bookingId: o.bookingId, orderId: o.id, shipperId: o.shipperId, carrierId: o.carrierId!, carrierHalalas: o.returnCarrierHalalas!, marginHalalas: o.returnMarginHalalas!, vatHalalas: o.returnVatHalalas!, totalHalalas: o.returnTotalHalalas }).onConflictDoNothing();
  }

  // ----- Reading -----
  /** Reads on after `cursor`, or gives the page with the number `page`. One row more than `limit` says that there is a next page. */
  async list(actor: Actor, q: { cursor?: string; page?: number; limit: number; status?: OrderStatus; active?: boolean; kind?: Order['kind']; search?: string }) {
    const number = q.search && Number(/^\D*(\d{1,12})$/.exec(q.search)?.[1] ?? NaN), like = q.search && contains(q.search);
    const found = like ? or(number ? or(eq(orders.number, number), eq(bookings.number, number)) : undefined, ilike(drivers.fullName, like), ilike(vehicles.plate, like),
      sql`exists (select 1 from order_stops s where s.order_id = ${orders.id} and s.name ilike ${like})`) : undefined;
    const place = (kind: 'pickup' | 'delivery') => sql<string>`(select s.name from order_stops s where s.order_id = ${orders.id} and s.kind = ${kind} order by s.seq ${kind === 'pickup' ? sql`asc` : sql`desc`} limit 1)`;
    const where = and(this.scope(actor), q.status && eq(orders.status, q.status), q.kind && eq(orders.kind, q.kind), found, q.active ? inArray(orders.status, ACTIVE) : undefined);
    const rows = this.db.q.select({ order: orders, driverName: drivers.fullName, plate: vehicles.plate, bookingNumber: bookings.number, parentNumber: sql<number | null>`(select p.number::int from orders p where p.id = ${orders.parentId})`, from: place('pickup'), to: place('delivery'), stops: sql<number>`(select count(*)::int from order_stops s where s.order_id = ${orders.id})` })
      .from(orders).innerJoin(bookings, eq(bookings.id, orders.bookingId)).leftJoin(drivers, eq(drivers.id, orders.driverId)).leftJoin(vehicles, eq(vehicles.id, orders.vehicleId))
      .where(and(where, q.cursor && !q.page ? sql`${orders.number} < ${Number(q.cursor) || 0}` : undefined))
      .orderBy(desc(orders.number)).limit(q.limit + 1).offset(q.page ? (q.page - 1) * q.limit : 0);
    const all = this.db.q.select({ n: count() }).from(orders).innerJoin(bookings, eq(bookings.id, orders.bookingId)).leftJoin(drivers, eq(drivers.id, orders.driverId)).leftJoin(vehicles, eq(vehicles.id, orders.vehicleId)).where(where);
    const [list, [total]] = await Promise.all([rows, all]);
    return { rows: list, total: total!.n };
  }

  async detail(actor: Actor, id: string) {
    const order = await this.mustSee(actor, id);
    const [stops, packs, proofList, attempts, [booking], [driver], [vehicle], names, family, [pos]] = await Promise.all([
      this.db.q.select().from(orderStops).where(eq(orderStops.orderId, id)).orderBy(orderStops.seq),
      this.db.q.select().from(packages).where(eq(packages.orderId, id)).orderBy(packages.pieceNo),
      this.db.q.select().from(proofs).where(eq(proofs.orderId, id)).orderBy(proofs.createdAt),
      this.db.q.select().from(stopAttempts).where(eq(stopAttempts.orderId, id)).orderBy(stopAttempts.occurredAt),
      this.db.q.select().from(bookings).where(eq(bookings.id, order.bookingId)),
      order.driverId ? this.db.q.select().from(drivers).where(eq(drivers.id, order.driverId)) : [],
      order.vehicleId ? this.db.q.select().from(vehicles).where(eq(vehicles.id, order.vehicleId)) : [],
      this.db.q.select({ id: companies.id, nameEn: companies.nameEn, nameAr: companies.nameAr }).from(companies).where(inArray(companies.id, [order.shipperId, order.carrierId].filter((x): x is string => !!x))),
      this.db.q.select({ id: orders.id, number: orders.number, parentId: orders.parentId }).from(orders).where(or(eq(orders.parentId, id), order.parentId ? eq(orders.id, order.parentId) : undefined)),
      this.db.q.select({ state: lastPositions.state }).from(lastPositions).where(eq(lastPositions.orderId, id)),
    ]);
    return {
      event: currentEvent(order, stops, pos?.state.fences), attempts, shipper: names.find((c) => c.id === order.shipperId)!, carrier: names.find((c) => c.id === order.carrierId) ?? null,
      returnOrder: family.find((o) => o.parentId === id) ?? null, parentOrder: family.find((o) => o.id === order.parentId) ?? null,
      order, stops, packages: packs, proofs: proofList, booking: booking!, driver: driver ?? null, vehicle: vehicle ?? null,
    };
  }

  async timeline(actor: Actor, id: string) {
    await this.mustSee(actor, id);
    const [steps, trip] = await Promise.all([
      this.db.q.select().from(orderEvents).where(eq(orderEvents.orderId, id)),
      this.db.q.select({ type: tripEvents.type, occurredAt: tripEvents.occurredAt, stopId: tripEvents.stopId, name: orderStops.name }).from(tripEvents).innerJoin(orderStops, eq(orderStops.id, tripEvents.stopId)).where(eq(tripEvents.orderId, id)),
    ]);
    return [
      ...steps.map((e) => ({ source: 'step' as const, type: e.type, occurredAt: e.occurredAt, stopId: null, place: null, data: e.data })),
      ...trip.map((e) => ({ source: 'gps' as const, type: e.type, occurredAt: e.occurredAt, stopId: e.stopId, place: e.name, data: {} })),
    ].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  }

  async driverTrips(actor: Actor) {
    const list = await this.db.q.select({ id: orders.id, status: orders.status }).from(orders).where(and(eq(orders.driverId, actor.driverId!), inArray(orders.status, ['assigned', ...ACTIVE]))).orderBy(orders.number);
    const active = list.find((o) => ACTIVE.includes(o.status));
    return { active: active ? await this.detail(actor, active.id) : null, waiting: await Promise.all(list.filter((o) => o.status === 'assigned').map((o) => this.detail(actor, o.id))) };
  }

  reasons(db: Database | Tx = this.db.q) { return db.select().from(exceptionReasons).orderBy(exceptionReasons.stage, exceptionReasons.code); }

  // ----- helpers -----
  /** Always the booking first and the order second, so two requests can never wait for each other. */
  private async lock(tx: Tx, orderId: string, who: SQL) {
    const [found] = await tx.select({ bookingId: orders.bookingId }).from(orders).where(and(eq(orders.id, orderId), who));
    if (!found) throw new AppError('not_found');
    const [booking] = await tx.select().from(bookings).where(eq(bookings.id, found.bookingId)).for('no key update');
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), who)).for('no key update');
    if (!order) throw new AppError('not_found');
    return { order, booking: booking! };
  }
  private async orderOfStop(actor: Actor, stopId: string) {
    const [found] = await this.db.q.select({ orderId: orderStops.orderId }).from(orderStops).innerJoin(orders, eq(orders.id, orderStops.orderId))
      .where(and(eq(orderStops.id, stopId), eq(orders.driverId, actor.driverId!)));
    if (!found) throw new AppError('not_found');
    return found.orderId;
  }
  /** Tells open maps to load this trip, and its return, again. */
  private async changed(orderId: string) {
    const list = await this.db.q.select().from(orders).where(or(eq(orders.id, orderId), eq(orders.parentId, orderId)));
    for (const o of list) await publish(this.db, { orderId: o.id, shipperId: o.shipperId, carrierId: o.carrierId, number: orderNo(o.number), events: [], changed: true });
  }
  private tellShipper(tx: Tx, order: Order, type: 'trip_started' | 'stop_done' | 'order_finished', data: Record<string, unknown> = {}) {
    return notify(tx, { companyId: order.shipperId }, { type, entity: 'order', entityId: order.id, data: { order: orderNo(order.number), ...data } });
  }
  private mustBeAt(stop: Stop, p: { lat: number; lng: number }) {
    if (placeOf(p, stop) !== 'inner') throw new AppError('outside_geofence', { stop: stop.name });
  }
  /** The phone's clock can be wrong. A time in the future becomes now. */
  private phoneTime(iso: string) { return new Date(Math.min(new Date(iso).getTime(), Date.now())); }
  private event(tx: Tx, orderId: string, type: string, actorId: string, data: Record<string, unknown> = {}, occurredAt?: Date) {
    return tx.insert(orderEvents).values({ orderId, type, actorId, occurredAt, data: JSON.parse(JSON.stringify(data)) });
  }
  private async localeOf(tx: Tx, userId: string) {
    const { rows } = await tx.execute<{ locale: string }>(sql`select locale from users where id = ${userId}`);
    return rows[0]?.locale ?? 'en';
  }
}
