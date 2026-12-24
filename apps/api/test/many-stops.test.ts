import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as t from '../src/db/schema';
import { currentEvent, EventStop } from '../src/orders/current-event';
import { DAMMAM, JEDDAH, PLACE, reset, RIYADH, startApp, World } from './helpers';

let w: World;
let m: Awaited<ReturnType<World['market']>>;
beforeAll(async () => { w = await startApp(); });
beforeEach(async () => { await reset(w.db); m = await w.market(); });
afterAll(() => w.stop());

const now = () => new Date().toISOString();
type P = { code: string; printedCode: string | null; pickupStopId: string; deliveryStopId: string; deliveryStatus: string };
type S = { id: string; seq: number; kind: string; status: string; name: string; lat: number; lng: number; failedAttempts: number };
type O = { id: string; number: string; status: string; stops: S[]; packages: P[]; event: { type: string; stopId: string | null }; returnOrder: { id: string; number: string } | null; parentOrder: { id: string } | null };

/** A second warehouse in Riyadh and three shops along the way to Jeddah. */
async function places() {
  const id = m.shipper.company.id, at = (n: number) => ({ lat: 24.7136 - n * 0.4, lng: 46.6753 - n });
  const second = await w.location(id, RIYADH, { lat: 24.6, lng: 46.8 });
  const shops = [await w.location(id, JEDDAH, at(1)), await w.location(id, JEDDAH, at(2)), await w.location(id, JEDDAH, at(3))];
  return { second, shops };
}
const drop = (l: { id: string }) => ({ kind: 'delivery', locationId: l.id });
const pick = (l: { id: string }) => ({ kind: 'pickup', locationId: l.id });
const order = async (id: string): Promise<O> => (await m.shipper.api('get', `/orders/${id}`)).body;
async function start(over: Record<string, unknown>) {
  const b = await m.book(over);
  await m.carrier.api('post', `/bookings/${b.id}/accept`, undefined, 200);
  const id = b.orders[0].id as string;
  await m.carrier.api('post', `/orders/${id}/assign`, { driverId: m.man.driver.id, vehicleId: m.truck.id }, 200);
  await m.man.api('post', `/driver/orders/${id}/accept`, undefined, 200);
  return { b, id, o: await order(id) };
}
const scanAt = (id: string, stop: S, packs: P[], over: object = {}) => w.scan(m.man, id, packs.map((p) => ({ code: p.printedCode ?? p.code, stage: stop.kind, lat: stop.lat, lng: stop.lng, ...over })));
async function close(stop: S, expected = 200) {
  return (await m.man.api('post', `/driver/stops/${stop.id}/complete`, { photoIds: [await w.upload(m.man.token)], signatureId: await w.upload(m.man.token), receivedBy: 'Huda Omar', lat: stop.lat, lng: stop.lng, completedAt: now() }, expected)).body;
}
async function fail(stop: S, reasonCode = 'ST_NO_ANSWER', over: object = {}, expected = 200) {
  return (await m.man.api('post', `/driver/stops/${stop.id}/fail`, { clientKey: randomUUID(), reasonCode, lat: stop.lat, lng: stop.lng, occurredAt: now(), ...over }, expected)).body;
}
const serve = async (id: string, stop: S, packs: P[]) => { await scanAt(id, stop, packs.filter((p) => (stop.kind === 'pickup' ? p.pickupStopId : p.deliveryStopId) === stop.id)); return close(stop); };

describe('booking a route with several stops', () => {
  it('sends every package to its own stop and charges for the extra stops', async () => {
    const { second, shops } = await places();
    const b = await m.book({ stops: [pick(m.from), pick(second), drop(shops[0]!), drop(shops[1]!)], items: [
      { productId: m.item.id, quantity: 2, pickup: 1, delivery: 3 }, { productId: m.item.id, quantity: 1, pickup: 2, delivery: 3 }, { productId: m.item.id, quantity: 4, pickup: 2, delivery: 4 }] });
    // SAR 2,400 for the road and SAR 150 for each of two extra stops, then 10% margin and 15% VAT
    expect(b.price).toMatchObject({ freightHalalas: 297_000, vatHalalas: 44_550, totalHalalas: 341_550 });
    const o = await order(b.orders[0].id);
    expect(o.stops.map((s) => s.kind)).toEqual(['pickup', 'pickup', 'delivery', 'delivery']);
    const seq = (id: string) => o.stops.find((s) => s.id === id)!.seq;
    expect(o.packages.map((p) => [seq(p.pickupStopId), seq(p.deliveryStopId)])).toEqual([[1, 3], [1, 3], [2, 3], [2, 4], [2, 4], [2, 4], [2, 4]]);
    expect((await m.shipper.api('post', '/quotes', { stops: [RIYADH, RIYADH, JEDDAH, JEDDAH].map((cityId, n) => ({ kind: n < 2 ? 'pickup' : 'delivery', cityId })) }, 200)).body.totalHalalas).toBe(341_550);
  });
  it('gives each truck only the stops it needs', async () => {
    const { shops } = await places();
    const b = await m.book({ vehicleCount: 2, stops: [pick(m.from), ...shops.map(drop)], items: [{ vehicleNo: 1, productId: m.item.id, quantity: 1, delivery: 2 }, { vehicleNo: 2, productId: m.item.id, quantity: 1, delivery: 3 }, { vehicleNo: 2, productId: m.item.id, quantity: 1, delivery: 4 }] });
    const names = await Promise.all(b.orders.map(async (x: { id: string }) => (await order(x.id)).stops.map((s) => s.name)));
    expect(names).toEqual([[m.from.name, shops[0]!.name], [m.from.name, shops[1]!.name, shops[2]!.name]]);
  });
  it('uses the dearest delivery city and waits for staff when one road has no price', async () => {
    const far = await w.location(m.shipper.company.id, DAMMAM, { lat: 26.42, lng: 50.08 });
    const stops = [pick(m.from), drop(m.to), drop(far)];
    expect((await m.book({ stops, items: [] })).status).toBe('needs_price');
    await w.rate(RIYADH, DAMMAM, 500_000);
    expect((await m.book({ stops, items: [] })).price.freightHalalas).toBe(566_500); // (5000 + 150) × 1.1
  });
  it('explains what is wrong with a route', async () => {
    const { second, shops } = await places();
    const item = (over: object) => [{ productId: m.item.id, quantity: 1, ...over }];
    const cases: [Record<string, unknown>, string][] = [
      [{ stops: [drop(m.to), pick(m.from)] }, 'stops'], [{ stops: [pick(m.from), pick(second)] }, 'stops'], [{ stops: [pick(m.from), drop(m.to), drop(m.to)] }, 'stops.2.locationId'],
      [{ stops: [pick(m.from), drop(shops[0]!), drop(shops[1]!)], items: item({}) }, 'items.0.delivery'],
      [{ stops: [pick(m.from), drop(shops[0]!), drop(shops[1]!)], items: item({ delivery: 1 }) }, 'items.0.delivery'],
      [{ stops: [pick(m.from), drop(shops[0]!), pick(second), drop(shops[1]!)], items: item({ pickup: 3, delivery: 2 }) }, 'items.0.delivery'],
      [{ stops: [pick(m.from), drop(shops[0]!), drop(shops[1]!)], items: item({ delivery: 2 }) }, 'stops.2'],
      [{ stops: [pick(m.from), pick(second), drop(m.to)], items: [] }, 'items'],
    ];
    for (const [over, field] of cases) {
      const r = await m.shipper.api('post', '/bookings', m.body(over), 400);
      expect(r.body.details[0].field, JSON.stringify(over)).toBe(field);
    }
  });
  it('shows a booking for a carrier group only to that group', async () => {
    const other = await w.company('carrier');
    const [g] = await w.db.q.insert(t.carrierGroups).values({ shipperId: m.shipper.company.id, name: 'West' }).returning();
    await w.db.q.insert(t.carrierGroupMembers).values({ groupId: g!.id, carrierId: m.carrier.company.id });
    await m.book({ visibility: 'groups', groupIds: [g!.id] });
    expect((await m.carrier.api('get', '/bookings/open')).body.items).toHaveLength(1);
    expect((await other.api('get', '/bookings/open')).body.items).toHaveLength(0);
    await m.shipper.api('post', '/bookings', m.body({ visibility: 'groups', groupIds: [randomUUID()] }), 404);
  });
});

describe('a trip with five stops where one delivery fails', () => {
  it('closes correctly and creates one return with the same driver and truck', async () => {
    const { second, shops } = await places();
    const { id, o, b } = await start({ stops: [pick(m.from), pick(second), ...shops.map(drop)], items: [
      { productId: m.item.id, quantity: 2, pickup: 1, delivery: 3 }, { productId: m.item.id, quantity: 1, pickup: 1, delivery: 4 }, { productId: m.item.id, quantity: 2, pickup: 2, delivery: 4 }, { productId: m.item.id, quantity: 1, pickup: 2, delivery: 5 }] });
    const [p1, p2, d1, d2, d3] = o.stops as [S, S, S, S, S];
    expect(o.event).toMatchObject({ type: 'to_pickup', stopId: p1.id });
    expect((await serve(id, p1, o.packages)).event).toMatchObject({ type: 'to_pickup', stopId: p2.id });
    await fail(d2, 'ST_NO_ANSWER', {}, 409); // half of its goods are not loaded yet
    expect((await serve(id, p2, o.packages)).event).toMatchObject({ type: 'in_transit', stopId: d1.id });
    await serve(id, d1, o.packages);
    // First try at the second shop: closed, so the driver goes on and comes back later.
    await fail(d2, 'ST_CLOSED', {}, 400);
    const key = randomUUID(), photoId = await w.upload(m.man.token);
    for (let i = 0; i < 2; i++) await fail(d2, 'ST_CLOSED', { clientKey: key, photoId });
    let x = await order(id);
    expect(x.stops[3]).toMatchObject({ status: 'pending', failedAttempts: 1 });
    expect(x.event).toMatchObject({ stopId: d3.id });
    await m.shipper.api('get', `/files/${photoId}`);
    x = await serve(id, d3, o.packages);
    expect(x).toMatchObject({ status: 'in_transit', event: { stopId: d2.id } });
    x = await fail(d2);
    expect(x.status).toBe('partly_delivered');
    expect(x.stops.map((s) => s.status)).toEqual(['completed', 'completed', 'completed', 'failed', 'completed']);
    expect(x.returnOrder).not.toBeNull();

    // The goods go back to the warehouses they came from, with the labels they already have.
    const trip = (await m.man.api('get', '/driver/trip')).body;
    const ret: O = trip.active;
    expect(ret).toMatchObject({ id: x.returnOrder!.id, kind: 'return', status: 'in_transit', parentOrder: { id }, driver: { id: m.man.driver.id }, vehicle: { id: m.truck.id } });
    expect(ret.stops.map((s) => [s.kind, s.name, s.status])).toEqual([['pickup', d2.name, 'completed'], ['delivery', p1.name, 'pending'], ['delivery', p2.name, 'pending']]);
    const wentBack = o.packages.filter((p) => p.deliveryStopId === d2.id).map((p) => p.code);
    expect(ret.packages.map((p) => p.printedCode)).toEqual(wentBack);
    expect((await m.shipper.api('get', `/bookings/${b.id}`)).body.status).toBe('in_progress');
    // A closed warehouse does not end a return: the driver tries again as often as needed.
    for (let i = 0; i < 3; i++) await fail(ret.stops[1]!);
    await serve(ret.id, ret.stops[1]!, ret.packages);
    expect((await serve(ret.id, ret.stops[2]!, ret.packages)).status).toBe('delivered');
    expect((await m.shipper.api('get', `/bookings/${b.id}`)).body.status).toBe('completed');
    expect(await w.db.q.select().from(t.invoices)).toHaveLength(1);
    expect((await m.man.api('get', '/driver/trip')).body.active).toBeNull();
  });
});

describe('returns', () => {
  it('take back refused and damaged goods in one order, but not missing ones', async () => {
    const { id, o } = await start({ items: [{ productId: m.item.id, quantity: 4 }] });
    await serve(id, o.stops[0]!, o.packages);
    const [a, b, c, d] = o.packages as [P, P, P, P], stop = o.stops[1]!;
    await scanAt(id, stop, [a]);
    await scanAt(id, stop, [b], { reasonCode: 'DL_REFUSED', note: 'Too late in the season' });
    await scanAt(id, stop, [c], { reasonCode: 'DL_DAMAGED', photoId: await w.upload(m.man.token) });
    await fail(stop, 'ST_NO_ANSWER', {}, 409); // some goods are delivered, so the stop did not fail
    await scanAt(id, stop, [d], { reasonCode: 'DL_MISSING' });
    const done: O = await close(stop);
    expect(done.status).toBe('partly_delivered');
    expect((await order(done.returnOrder!.id)).packages.map((p) => p.printedCode)).toEqual([b.code, c.code]);
  });
  it('are not made when nothing was loaded or everything arrived', async () => {
    const { id, o } = await start({});
    await scanAt(id, o.stops[0]!, [o.packages[0]!], { reasonCode: 'PU_NOT_FOUND' });
    await scanAt(id, o.stops[0]!, o.packages.slice(1));
    await close(o.stops[0]!);
    const done: O = await serve(id, o.stops[1]!, o.packages.slice(1));
    expect(done).toMatchObject({ status: 'partly_delivered', returnOrder: null });
  });
  it('end at once when the reason is final, and are free until staff set a price', async () => {
    const { id, o } = await start({});
    await serve(id, o.stops[0]!, o.packages);
    const x: O = await fail(o.stops[1]!, 'ST_REFUSED', { note: 'Wrong season' });
    expect(x.status).toBe('not_delivered');
    const staff = await w.staff(), returnId = x.returnOrder!.id;
    await staff.api('put', `/orders/${id}/return-price`, { carrierHalalas: 100_000 }, 409); // not a return
    await staff.api('put', `/orders/${returnId}/return-price`, { carrierHalalas: 100_000 });
    expect((await m.shipper.api('get', `/orders/${returnId}`)).body.returnPrice).toMatchObject({ carrierHalalas: null, marginHalalas: null, totalHalalas: 126_500 });
    expect((await m.carrier.api('get', `/orders/${returnId}`)).body.returnPrice).toMatchObject({ carrierHalalas: 100_000, marginHalalas: null, totalHalalas: null });
    const ret = await order(returnId);
    await serve(returnId, ret.stops[1]!, ret.packages);
    expect((await w.db.q.select().from(t.invoices).where(eq(t.invoices.orderId, returnId)))[0]).toMatchObject({ kind: 'return', totalHalalas: 126_500 });
    await staff.api('put', `/orders/${returnId}/return-price`, { carrierHalalas: 1000 }, 409); // the invoice is out
  });
  it('receive the points that an offline phone sends for the first order', async () => {
    const { id, o } = await start({});
    await serve(id, o.stops[0]!, o.packages);
    const x: O = await fail(o.stops[1]!, 'ST_REFUSED', { note: 'No' });
    await new Promise((r) => setTimeout(r, 30));
    const sent = await m.man.api('post', '/driver/locations', { orderId: id, pings: [{ ...PLACE.jeddah, recordedAt: now() }] }, 202);
    expect(sent.body).toEqual({ accepted: 1, ignored: 0 });
    const [[, fields]] = await w.db.redis.xrange('pings', '-', '+') as [[string, string[]]];
    expect(JSON.parse(fields[1]!).orderId).toBe(x.returnOrder!.id);
  });
});

describe('a stop with nothing to deliver', () => {
  it('is left out, and the trip still ends', async () => {
    const { second, shops } = await places();
    const { id, o } = await start({ stops: [pick(m.from), drop(shops[0]!), pick(second), drop(shops[1]!)], items: [{ productId: m.item.id, quantity: 1, pickup: 1, delivery: 2 }, { productId: m.item.id, quantity: 1, pickup: 3, delivery: 4 }] });
    await serve(id, o.stops[0]!, o.packages);
    await serve(id, o.stops[1]!, o.packages);
    await scanAt(id, o.stops[2]!, [o.packages[1]!], { reasonCode: 'PU_NOT_READY' });
    const done: O = await close(o.stops[2]!);
    expect(done.status).toBe('partly_delivered');
    expect(done.stops[3]!.status).toBe('skipped');
  });
});

describe('the bell', () => {
  it('tells the right people about each step', async () => {
    const { id, o } = await start({});
    await serve(id, o.stops[0]!, o.packages);
    await fail(o.stops[1]!);
    await serve(id, o.stops[1]!, o.packages);
    const rows = await w.db.q.select({ type: t.notifications.type, userId: t.notifications.userId }).from(t.notifications).orderBy(t.notifications.id);
    const of = (u: string) => rows.filter((r) => r.userId === u).map((r) => r.type);
    expect(of(m.shipper.user.id)).toEqual(['booking_accepted', 'trip_started', 'stop_failed', 'order_finished']);
    expect(of(m.carrier.user.id)).toEqual(['stop_failed']);
    expect(of(m.man.user.id)).toEqual(['order_assigned']);
  });
});

describe('the current event', () => {
  const stop = (id: string, seq: number, kind: 'pickup' | 'delivery', over: Partial<EventStop> = {}): EventStop => ({ id, seq, kind, status: 'pending', failedAttempts: 0, arrivedAt: null, completedAt: null, ...over });
  const trip = { status: 'in_transit' as const, acceptedAt: new Date(1000), completedAt: null };
  const done = { status: 'completed', arrivedAt: new Date(2000), completedAt: new Date(3000) };
  it('follows the truck, also when it stops somewhere else first', () => {
    const stops = [stop('a', 1, 'pickup', done), stop('b', 2, 'delivery'), stop('c', 3, 'delivery', { arrivedAt: new Date(5000) })];
    expect(currentEvent(trip, stops, { c: 'inner' })).toEqual({ type: 'unloading', stopId: 'c', since: new Date(5000) });
    expect(currentEvent(trip, stops, { c: 'outside', b: 'outer' })).toMatchObject({ type: 'arriving', stopId: 'b', since: new Date(3000) });
  });
  it('sends the truck back to a failed stop last', () => {
    const stops = [stop('a', 1, 'pickup', done), stop('b', 2, 'delivery', { failedAttempts: 1 }), stop('c', 3, 'delivery')];
    expect(currentEvent(trip, stops)).toMatchObject({ type: 'in_transit', stopId: 'c' });
  });
  it('is empty before the driver accepts and after the end', () => {
    expect(currentEvent({ ...trip, status: 'assigned' }, [stop('a', 1, 'pickup')]).type).toBe('waiting');
    expect(currentEvent({ ...trip, status: 'delivered', completedAt: new Date(9000) }, []).type).toBe('finished');
  });
});
