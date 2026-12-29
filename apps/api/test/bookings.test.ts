import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as t from '../src/db/schema';
import { count, DAMMAM, inHours, JEDDAH, PLACE, reset, RIYADH, startApp, World } from './helpers';

let w: World;
type Market = Awaited<ReturnType<World['market']>>;
let m: Market;
beforeAll(async () => { w = await startApp(); });
beforeEach(async () => { await reset(w.db); m = await w.market(); });
afterAll(() => w.stop());

describe('making a booking', () => {
  it('saves the price, one order per truck and one package per unit', async () => {
    const b = await m.book({ vehicleCount: 2, items: [{ vehicleNo: 1, productId: m.item.id, quantity: 3 }, { vehicleNo: 2, productId: m.item.id, quantity: 2 }] });
    expect(b).toMatchObject({ number: 'RFB-1', status: 'open', price: { carrierHalalas: null, marginHalalas: null, freightHalalas: 528_000, vatHalalas: 79_200, totalHalalas: 607_200 } });
    expect(b.orders.map((o: { number: string }) => o.number)).toEqual(['ORD0000001', 'ORD0000002']);
    const first = (await m.shipper.api('get', `/orders/${b.orders[0].id}`)).body;
    expect(first.packages.map((p: { code: string }) => p.code)).toEqual(['ORD0000001.001', 'ORD0000001.002', 'ORD0000001.003']);
    expect(first.stops.map((s: { kind: string }) => s.kind)).toEqual(['pickup', 'delivery']);
    expect(first.stops[1].receiverPhone).toBe('+966555123456');
  });
  it('makes one package for a load without products', async () => {
    const b = await m.book({ items: [], goodsDescription: 'Loose sand' });
    const o = (await m.shipper.api('get', `/orders/${b.orders[0].id}`)).body;
    expect(o.packages).toHaveLength(1);
    expect(o.packages[0]).toMatchObject({ sku: 'LOAD', nameEn: 'Loose sand' });
  });
  it('waits for a staff price when the route has no rate, and never invents one', async () => {
    const dammam = await w.location(m.shipper.company.id, DAMMAM, { lat: 26.42, lng: 50.08 });
    const b = await m.book({ stops: m.stops(dammam.id) });
    expect(b).toMatchObject({ status: 'needs_price', price: { totalHalalas: null } });
    expect((await m.carrier.api('get', '/bookings/open')).body.items).toEqual([]);
    await m.carrier.api('post', `/bookings/${b.id}/accept`, undefined, 404);
    const staff = await w.staff('staff_agent');
    const priced = (await staff.api('put', `/bookings/${b.id}/price`, { carrierHalalasPerVehicle: 100_000 })).body;
    expect(priced).toMatchObject({ status: 'open', price: { carrierHalalas: 100_000, marginHalalas: 10_000, vatHalalas: 16_500, totalHalalas: 126_500 } });
    await staff.api('put', `/bookings/${b.id}/price`, { carrierHalalasPerVehicle: 1000 }, 409);
    await m.carrier.api('post', `/bookings/${b.id}/accept`, undefined, 200);
  });
  it('keeps its price and address when the rate, margin or location changes later', async () => {
    const b = await m.book();
    const staff = await w.staff();
    await staff.api('put', '/delivery-rates', { fromCityId: RIYADH, toCityId: JEDDAH, amountHalalas: 999_900 });
    await staff.api('put', '/price-settings', { marginBps: 5000, vatBps: 500, extraStopHalalas: 0 });
    await w.db.q.update(t.locations).set({ address: 'Changed', lat: 0 }).where(eq(t.locations.id, m.from.id));
    const again = (await m.shipper.api('get', `/bookings/${b.id}`)).body;
    expect(again.price).toEqual(b.price);
    expect(again.stops[0]).toMatchObject({ address: 'King Fahd Road', lat: PLACE.riyadh.lat });
    expect((await m.book()).price.totalHalalas).not.toBe(b.price.totalHalalas);
  });
  it('refuses wrong times, places, products and amounts, and saves nothing', async () => {
    const other = await w.company('shipper');
    const theirPlace = await w.location(other.company.id), theirItem = await w.product(other.company.id);
    const cases: [Record<string, unknown>, number][] = [
      [{ closesAt: inHours(-1) }, 400], [{ closesAt: inHours(30) }, 400], [{ deliverBy: inHours(23) }, 400],
      [{ stops: m.stops(m.to.id, m.to.id) }, 400], [{ stops: m.stops(m.to.id, theirPlace.id) }, 404],
      [{ items: [{ vehicleNo: 1, productId: theirItem.id, quantity: 1 }] }, 404], [{ items: [{ vehicleNo: 2, productId: m.item.id, quantity: 1 }] }, 400],
      [{ items: [{ vehicleNo: 1, productId: m.item.id, quantity: 300 }, { vehicleNo: 1, productId: m.item.id, quantity: 300 }] }, 400],
      [{ vehicleCount: 0 }, 400], [{ weightKg: -5 }, 400], [{ vehicleType: 'rocket' }, 400], [{ visibility: 'chosen' }, 400], [{ visibility: 'chosen', carrierIds: [other.company.id] }, 404],
    ];
    for (const [over, status] of cases) await m.shipper.api('post', '/bookings', m.body(over), status);
    const past = await m.shipper.api('post', '/bookings', m.body({ pickupAt: inHours(-2), closesAt: inHours(-3) }), 400);
    expect(past.body.details).toMatchObject([{ field: 'pickupAt' }]); // the field that the person must change
    expect([await count(w.db, 'bookings'), await count(w.db, 'orders'), await count(w.db, 'packages')]).toEqual([0, 0, 0]);
  });
  it('is only for shippers with an approved company', async () => {
    await m.carrier.api('post', '/bookings', m.body(), 403);
    await (await w.staff()).api('post', '/bookings', m.body(), 400); // staff must say for which shipper: test/access.test.ts
    await (await w.company('shipper', 'pending')).api('post', '/bookings', m.body(), 403);
    await w.guest('post', '/bookings', m.body(), 401);
  });
});

describe('quotes', () => {
  it('match the booking price and save nothing', async () => {
    const q = (await m.shipper.api('post', '/quotes', { stops: [{ kind: 'pickup', cityId: RIYADH }, { kind: 'delivery', cityId: JEDDAH }], vehicleCount: 1 }, 200)).body;
    const before = await count(w.db, 'locations');
    expect(q).toEqual({ available: true, freightHalalas: 264_000, vatHalalas: 39_600, totalHalalas: 303_600 });
    expect((await m.book()).price.totalHalalas).toBe(q.totalHalalas);
    expect(await count(w.db, 'locations')).toBe(before);
    expect((await m.shipper.api('post', '/quotes', { stops: [{ kind: 'pickup', cityId: JEDDAH }, { kind: 'delivery', cityId: RIYADH }] }, 200)).body.available).toBe(false); // the reverse needs its own rate
  });
  it('lets only staff with the permission change rates and settings, and keeps the history', async () => {
    const admin = await w.staff(), agent = await w.staff('staff_agent');
    await w.db.q.update(t.users).set({ permissions: ['bookings:delete', 'pricing:read'] }).where(eq(t.users.id, agent.user.id));
    await agent.api('put', '/delivery-rates', { fromCityId: RIYADH, toCityId: DAMMAM, amountHalalas: 1000 }, 403);
    await m.shipper.api('get', '/delivery-rates', undefined, 403);
    await admin.api('put', '/delivery-rates', { fromCityId: RIYADH, toCityId: JEDDAH, amountHalalas: 250_000 });
    await admin.api('put', '/delivery-rates', { fromCityId: RIYADH, toCityId: 999, amountHalalas: 250_000 }, 404);
    expect((await agent.api('get', '/delivery-rates')).body.items).toMatchObject([{ fromCityId: RIYADH, toCityId: JEDDAH, amountHalalas: 250_000 }]);
    expect(await count(w.db, 'delivery_rates')).toBe(2);
    expect((await agent.api('get', '/price-settings')).body).toEqual({ marginBps: 1000, vatBps: 1500, extraStopHalalas: 15000 });
    await w.db.q.update(t.users).set({ permissions: ['bookings:delete', 'pricing:read'] }).where(eq(t.users.id, agent.user.id));
    await agent.api('put', '/price-settings', { marginBps: 0, vatBps: 0, extraStopHalalas: 0 }, 403);
  });
});

describe('accepting', () => {
  it('lets exactly one of 50 carriers win when all press Accept at the same moment', async () => {
    const b = await m.book({ vehicleCount: 3, items: [] });
    const carriers = await Promise.all(Array.from({ length: 50 }, () => w.company('carrier')));
    const answers = await Promise.all(carriers.map((c) => c.api('post', `/bookings/${b.id}/accept`)));
    const won = answers.filter((a) => a.status === 200);
    expect(won).toHaveLength(1);
    expect(answers.filter((a) => a.body.code === 'already_taken')).toHaveLength(49);
    expect(await count(w.db, 'offers')).toBe(1);
    const winner = won[0]!.body.carrier.id;
    expect(await count(w.db, `orders where carrier_id = '${winner}'`)).toBe(3);
  });
  it('shows the carrier its pay, but not the margin or the shipper price', async () => {
    const b = await m.book();
    const seen = (await m.carrier.api('get', `/bookings/${b.id}`)).body;
    expect(seen.price).toEqual({ carrierHalalas: 240_000, marginHalalas: null, freightHalalas: null, vatHalalas: null, totalHalalas: null });
    expect(seen.stops[1]).toMatchObject({ receiverName: null, receiverPhone: null }); // private until accepted
    expect(seen.orders).toEqual([]);
    const accepted = (await m.carrier.api('post', `/bookings/${b.id}/accept`, undefined, 200)).body;
    expect(accepted.stops[1].receiverPhone).toBe('+966555123456');
    expect(accepted.orders).toHaveLength(1);
  });
  it('refuses a closed or cancelled booking', async () => {
    const a = await m.book(), b = await m.book();
    await w.db.q.update(t.bookings).set({ closesAt: new Date(Date.now() - 1000) }).where(eq(t.bookings.id, a.id));
    expect((await m.carrier.api('post', `/bookings/${a.id}/accept`, undefined, 409)).body.code).toBe('booking_closed');
    await m.shipper.api('post', `/bookings/${b.id}/cancel`, { reason: 'Not needed' }, 200);
    expect((await m.carrier.api('post', `/bookings/${b.id}/accept`, undefined, 409)).body.code).toBe('booking_closed');
  });
  it('respects who may see the booking', async () => {
    const chosen = await w.company('carrier'), approved = await w.company('carrier');
    await w.db.q.insert(t.approvedCarriers).values({ shipperId: m.shipper.company.id, carrierId: approved.company.id });
    const all = await m.book(), forApproved = await m.book({ visibility: 'approved' }), forChosen = await m.book({ visibility: 'chosen', carrierIds: [chosen.company.id] });
    const open = async (c: typeof chosen) => (await c.api('get', '/bookings/open')).body.items.map((b: { id: string }) => b.id);
    expect(await open(m.carrier)).toEqual([all.id]);
    expect(await open(approved)).toEqual([forApproved.id, all.id]);
    expect(await open(chosen)).toEqual([forChosen.id, all.id]);
    await m.carrier.api('get', `/bookings/${forChosen.id}`, undefined, 404);
    await m.carrier.api('post', `/bookings/${forChosen.id}/accept`, undefined, 404);
    await chosen.api('post', `/bookings/${forChosen.id}/accept`, undefined, 200);
  });
});

describe('lists', () => {
  it('give every booking once across pages, newest first, and only your own', async () => {
    for (let i = 0; i < 7; i++) await m.book();
    const other = await w.company('shipper');
    expect((await other.api('get', '/bookings')).body.items).toEqual([]);
    const page = async (query: string) => { const { body } = await m.shipper.api('get', `/bookings?${query}`); return [body.total, body.items.map((b: { number: string }) => b.number)]; };
    expect(await page('limit=3')).toEqual([7, ['RFB-7', 'RFB-6', 'RFB-5']]);
    expect(await page('limit=3&page=2')).toEqual([7, ['RFB-4', 'RFB-3', 'RFB-2']]);
    expect(await page('limit=3&page=3')).toEqual([7, ['RFB-1']]);
    expect(await page('limit=3&page=9')).toEqual([7, []]);
    expect(await page('search=RFB-4')).toEqual([1, ['RFB-4']]);
    expect(await page('status=cancelled')).toEqual([0, []]);
    for (const wrong of ['limit=5000', 'page=0', 'page=1.5', "page=' or 1=1"]) await m.shipper.api('get', `/bookings?${wrong}`, undefined, 400);
  });
  it('give open bookings with a cursor, for "Show more"', async () => {
    for (let i = 0; i < 4; i++) await m.book();
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: { items: { number: string }[]; nextCursor: string | null } = (await m.carrier.api('get', `/bookings/open?limit=3${cursor ? `&cursor=${cursor}` : ''}`)).body;
      seen.push(...page.items.map((b) => b.number)); cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(['RFB-4', 'RFB-3', 'RFB-2', 'RFB-1']);
    expect((await m.carrier.api('get', "/bookings/open?cursor=' or 1=1")).body.items).toEqual([]);
  });
  it('show the addresses, and the plate and driver of every truck that has one', async () => {
    const row = async (who: { api: typeof m.shipper.api }) => (await who.api('get', '/bookings')).body.items[0];
    await m.trip('accepted', { vehicleCount: 2, items: [] });
    expect(await row(m.shipper)).toMatchObject({ vehicleCount: 2, trucks: [], stops: [{ kind: 'pickup', address: 'King Fahd Road' }, { kind: 'delivery', address: 'King Fahd Road' }] });
    const { orderId } = await m.trip('assigned', { vehicleCount: 2, items: [] }), trucks = [{ plate: m.truck.plate, driverName: m.man.driver.fullName }];
    for (const who of [m.shipper, m.carrier, await w.staff()]) expect((await row(who)).trucks).toEqual(trucks);
    await m.man.api('post', `/driver/orders/${orderId}/decline`, { reason: 'Truck is broken' });
    expect((await row(m.shipper)).trucks).toEqual([]);
  });
  it('filter open bookings by truck and city', async () => {
    await m.book();
    const n = async (q: string) => (await m.carrier.api('get', `/bookings/open?${q}`)).body.items.length;
    expect([await n('vehicleType=flatbed'), await n('vehicleType=reefer'), await n(`fromCityId=${RIYADH}&toCityId=${JEDDAH}`), await n(`fromCityId=${JEDDAH}`)]).toEqual([1, 0, 1, 0]);
  });
});

describe('cancelling', () => {
  it('is possible for the shipper until the first scan, and for staff until the truck leaves', async () => {
    const early = await m.trip('driver_accepted');
    expect((await m.shipper.api('post', `/bookings/${early.booking.id}/cancel`, { reason: 'Changed plans' }, 200)).body).toMatchObject({ status: 'cancelled', cancelReason: 'Changed plans', orders: [{ status: 'cancelled' }] });
    const loading = await m.trip('loading');
    expect((await m.shipper.api('post', `/bookings/${loading.booking.id}/cancel`, { reason: 'Changed plans' }, 409)).body.code).toBe('scan_started');
    const staff = await w.staff('staff_agent');
    await staff.api('post', `/bookings/${loading.booking.id}/cancel`, { reason: 'Truck broke down' }, 200);
    const moving = await m.trip('in_transit'); // the driver is free again after the cancel
    expect((await staff.api('post', `/bookings/${moving.booking.id}/cancel`, { reason: 'Too late' }, 409)).body.code).toBe('scan_started');
    await staff.api('post', `/bookings/${early.booking.id}/cancel`, { reason: 'Again' }, 409);
  });
  it('never leaves a cancelled booking with a scanned package when both happen together', async () => {
    for (let i = 0; i < 8; i++) {
      const { booking, orderId, order } = await m.trip('driver_accepted');
      const [cancel] = await Promise.all([m.shipper.api('post', `/bookings/${booking.id}/cancel`, { reason: 'Race' }), w.scan(m.man, orderId, [{ code: order.packages[0].code, stage: 'pickup', ...PLACE.riyadh }])]);
      const [row] = (await w.db.q.execute<{ status: string; scans: number }>(sql`select o.status, (select count(*)::int from package_scans s where s.order_id = o.id) as scans from orders o where o.id = ${orderId}`)).rows;
      expect([['cancelled', 0], ['loading', 1]]).toContainEqual([row!.status, row!.scans]);
      expect(cancel.status).toBe(row!.status === 'cancelled' ? 200 : 409);
      if (row!.status === 'loading') await (await w.staff()).api('post', `/bookings/${booking.id}/cancel`, { reason: 'Clean up' }, 200);
    }
  });
  it('is not possible for another shipper or a carrier', async () => {
    const b = await m.book();
    await (await w.company('shipper')).api('post', `/bookings/${b.id}/cancel`, { reason: 'Mine now' }, 404);
    await m.carrier.api('post', `/bookings/${b.id}/cancel`, { reason: 'Mine now' }, 403);
  });
});
