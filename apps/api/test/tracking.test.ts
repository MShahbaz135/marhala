import { sql } from 'drizzle-orm';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { io, Socket } from 'socket.io-client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Messenger } from '../src/notifications/messenger';
import { FAILED, PingWorker, STREAM } from '../src/tracking/ping-worker';
import { RetentionJob } from '../src/tracking/retention';
import { count, inHours, PLACE, reset, startApp, World } from './helpers';

let w: World, worker: PingWorker;
type Market = Awaited<ReturnType<World['market']>>;
let m: Market;
beforeAll(async () => { w = await startApp(); worker = new PingWorker(w.db, new Messenger()); });
beforeEach(async () => { await reset(w.db); m = await w.market(); await worker.prepare(); });
afterAll(() => w.stop());

const at = (secondsAgo: number) => new Date(Date.now() - secondsAgo * 1000).toISOString();
const north = (p: { lat: number; lng: number }, metres: number) => ({ lat: p.lat + metres / 111_195, lng: p.lng });
const send = (orderId: string, pings: object[], expected = 202) => m.man.api('post', '/driver/locations', { orderId, pings }, expected);
/** Lets the trip start earlier, so points from the last hour are accepted. */
const startedEarlier = (orderId: string, minutes = 60) => w.db.q.execute(sql`update orders set accepted_at = now() - make_interval(mins => ${minutes}) where id = ${orderId}`);
async function drain() {
  worker.start('test');
  for (let i = 0; i < 100 && (await w.db.redis.xlen(STREAM)) > 0; i++) await new Promise((r) => setTimeout(r, 20));
  await worker.stop();
  expect(await w.db.redis.xlen(STREAM)).toBe(0);
}

describe('from the phone to the database', () => {
  it('saves points, moves the truck and finds the arrival', async () => {
    const { orderId } = await m.trip('in_transit');
    await startedEarlier(orderId);
    const res = await send(orderId, [4000, 1500, 300].map((d, i) => ({ ...north(PLACE.jeddah, d), speedKmh: 60, heading: 180, accuracyM: 8, recordedAt: at(300 - i * 100) })));
    expect(res.body).toEqual({ accepted: 3, ignored: 0 });
    await drain();
    const live = (await m.shipper.api('get', '/tracking/live')).body.items;
    expect(live).toHaveLength(1);
    expect(live[0]).toMatchObject({ orderId, plate: m.truck.plate, position: { lat: north(PLACE.jeddah, 300).lat, speedKmh: 60 } });
    expect(live[0].stops[1].arrivedAt).not.toBeNull();
    const gps = (await m.shipper.api('get', `/orders/${orderId}/timeline`)).body.items.filter((e: { source: string }) => e.source === 'gps');
    expect(gps.map((e: { type: string; place: string }) => [e.type, e.place])).toEqual([['approaching', m.to.name], ['arrived', m.to.name]]);
    expect(await count(w.db, "outbox where template = 'truck_arrived'")).toBe(1);
  });
  it('shows the current event and the distance, and never a word about being late', async () => {
    const { orderId } = await m.trip('in_transit');
    await startedEarlier(orderId);
    const now = async () => { const [x] = (await m.shipper.api('get', `/tracking/live?orderId=${orderId}`)).body.items; return [x.event.type, x.stops[1].km]; };
    expect(await now()).toEqual(['in_transit', null]); // no position yet, so nothing is guessed
    await send(orderId, [{ ...north(PLACE.jeddah, 5000), recordedAt: at(300) }]); await drain();
    expect(await now()).toEqual(['in_transit', 6]);
    await send(orderId, [{ ...north(PLACE.jeddah, 1500), recordedAt: at(200) }]); await drain();
    expect((await now())[0]).toBe('arriving');
    await send(orderId, [{ ...north(PLACE.jeddah, 100), recordedAt: at(10) }]); await drain();
    expect(await now()).toEqual(['unloading', 0]);
  });
  it('saves a repeated message once', async () => {
    const { orderId } = await m.trip('in_transit');
    await startedEarlier(orderId);
    const pings = [4000, 300].map((d, i) => ({ ...north(PLACE.jeddah, d), recordedAt: at(300 - i * 200) }));
    for (let i = 0; i < 3; i++) await send(orderId, pings);
    await drain();
    expect(await count(w.db, 'tracking.pings')).toBe(2);
    expect(await count(w.db, 'tracking.trip_events')).toBe(1);
  });
  it('adds late points to the route without moving the truck back', async () => {
    const { orderId } = await m.trip('in_transit');
    await startedEarlier(orderId);
    await send(orderId, [{ ...north(PLACE.jeddah, 5000), recordedAt: at(10) }]);
    await drain();
    await send(orderId, [{ ...north(PLACE.jeddah, 9000), recordedAt: at(600) }, { ...north(PLACE.jeddah, 8000), recordedAt: at(500) }]);
    await drain();
    expect((await m.shipper.api('get', '/tracking/live')).body.items[0].position.lat).toBeCloseTo(north(PLACE.jeddah, 5000).lat, 6);
    const track = (await m.shipper.api('get', `/orders/${orderId}/track`)).body;
    expect(track.total).toBe(3);
    expect(track.points.map((p: { lat: number }) => p.lat)).toEqual([9000, 8000, 5000].map((d) => north(PLACE.jeddah, d).lat));
  });
  it('accepts only points of this driver and this trip', async () => {
    const { orderId, order } = await m.trip('in_transit');
    const p = { ...PLACE.riyadh, recordedAt: at(0) };
    const other = await w.driver(m.carrier.company.id);
    await other.api('post', '/driver/locations', { orderId, pings: [p] }, 404);
    await m.shipper.api('post', '/driver/locations', { orderId, pings: [p] }, 403);
    expect((await send(orderId, [{ ...p, recordedAt: at(86_400) }, { ...p, recordedAt: at(-3600) }, p])).body).toEqual({ accepted: 1, ignored: 2 });
    await send(orderId, [{ ...p, lat: 95 }], 400);
    await send(orderId, Array.from({ length: 501 }, () => p), 400);
    // After the delivery only the points from before it are welcome.
    await w.scan(m.man, orderId, order.packages.map((x: { code: string }) => ({ code: x.code, stage: 'delivery', ...PLACE.jeddah })));
    await m.man.api('post', `/driver/stops/${order.stops[1].id}/complete`, { photoIds: [await w.upload(m.man.token)], signatureId: await w.upload(m.man.token), receivedBy: 'Huda', ...PLACE.jeddah, completedAt: at(0) }, 200);
    await new Promise((r) => setTimeout(r, 30));
    expect((await send(orderId, [{ ...p, recordedAt: at(0) }])).body.accepted).toBe(0);
  });
  it('marks an impossible point and leaves it out of the route', async () => {
    const { orderId } = await m.trip('in_transit');
    await startedEarlier(orderId);
    await send(orderId, [{ ...PLACE.riyadh, recordedAt: at(90) }, { ...PLACE.jeddah, recordedAt: at(60) }, { ...north(PLACE.riyadh, 400), recordedAt: at(30) }]);
    await drain();
    expect(await count(w.db, 'tracking.pings where suspicious')).toBe(1);
    expect((await m.shipper.api('get', `/orders/${orderId}/track`)).body.total).toBe(2);
  });
  it('thins a long route but keeps its first and last point', async () => {
    const { orderId } = await m.trip('in_transit');
    await startedEarlier(orderId);
    await send(orderId, Array.from({ length: 400 }, (_, i) => ({ ...north(PLACE.riyadh, i * 20), recordedAt: at(3000 - i * 5) })));
    await drain();
    const { total, points } = (await m.shipper.api('get', `/orders/${orderId}/track?maxPoints=50`)).body;
    expect(total).toBe(400);
    expect(points.length).toBeLessThanOrEqual(52);
    expect(points[0].lat).toBeCloseTo(PLACE.riyadh.lat, 6);
    expect(points.at(-1).lat).toBeCloseTo(north(PLACE.riyadh, 399 * 20).lat, 6);
  });
});

describe('when something goes wrong', () => {
  it('sets a broken message aside and still saves the good ones', async () => {
    const { orderId } = await m.trip('in_transit');
    await w.db.redis.xadd(STREAM, '*', 'data', 'not json');
    await w.db.redis.xadd(STREAM, '*', 'data', JSON.stringify({ orderId, pings: [{ lat: 'x', lng: 1, recordedAt: 'never' }] }));
    await send(orderId, [{ ...PLACE.riyadh, recordedAt: at(0) }]);
    await drain();
    expect(await count(w.db, 'tracking.pings')).toBe(1);
    expect(await w.db.redis.xlen(FAILED)).toBe(2);
  });
  it('loses nothing when the worker stops before it saved', async () => {
    const { orderId } = await m.trip('in_transit');
    await send(orderId, [{ ...PLACE.riyadh, recordedAt: at(0) }]);
    await w.db.redis.xreadgroup('GROUP', 'gps', 'test', 'COUNT', 10, 'STREAMS', STREAM, '>'); // taken, then the power went off
    await drain();
    expect(await count(w.db, 'tracking.pings')).toBe(1);
  });
  it('keeps the points while the database does not answer', async () => {
    const { orderId } = await m.trip('in_transit');
    await send(orderId, [{ ...PLACE.riyadh, recordedAt: at(0) }]);
    const broken = new PingWorker({ redis: w.db.redis, tx: () => Promise.reject(new Error('down')), pool: { query: () => Promise.reject(new Error('down')) } } as never, new Messenger());
    broken.start('test');
    await new Promise((r) => setTimeout(r, 200));
    await broken.stop();
    expect(await w.db.redis.xlen(STREAM)).toBe(1);
    expect(await w.db.redis.xlen(FAILED)).toBe(0);
    await drain();
    expect(await count(w.db, 'tracking.pings')).toBe(1);
  });
  it('gives the same result when two workers get points of one trip together', async () => {
    const { orderId } = await m.trip('in_transit');
    await startedEarlier(orderId);
    const batch = (from: number) => [{ orderId, pings: Array.from({ length: 50 }, (_, i) => ({ ...north(PLACE.riyadh, (from + i) * 10), recordedAt: at(2000 - (from + i) * 5) })) }];
    await Promise.all([0, 50, 100, 150].map((n) => worker.save(batch(n))));
    expect(await count(w.db, 'tracking.pings')).toBe(200);
    expect((await m.shipper.api('get', '/tracking/live')).body.items[0].position.lat).toBeCloseTo(north(PLACE.riyadh, 1990).lat, 6);
  });
});

describe('the live map', () => {
  const open: Socket[] = [];
  const connect = (token: string) => new Promise<{ socket: Socket; got: { orderId: string; position: object; events: { type: string }[] }[]; error?: string }>((resolve) => {
    const socket = io(`http://127.0.0.1:${w.port}/live`, { auth: { token }, transports: ['websocket'], reconnection: false });
    open.push(socket);
    const got: never[] = [];
    socket.on('trip', (x) => got.push(x as never));
    socket.on('connect', () => setTimeout(() => resolve({ socket, got }), 30));
    socket.on('connect_error', (e) => resolve({ socket, got, error: e.message }));
  });
  afterAll(() => open.forEach((s) => s.close()));

  it('moves the truck without a refresh, only for the two companies and staff', async () => {
    const { orderId } = await m.trip('in_transit');
    await startedEarlier(orderId);
    const [shipper, carrier, staff, stranger] = await Promise.all([m.shipper, m.carrier, await w.staff('staff_agent'), await w.company('shipper')].map((x) => connect(x.token)));
    const began = Date.now();
    await send(orderId, [{ ...north(PLACE.jeddah, 300), speedKmh: 42, heading: 90, recordedAt: at(5) }]);
    worker.start('test');
    while (!shipper!.got.length && Date.now() - began < 3000) await new Promise((r) => setTimeout(r, 5));
    const seconds = (Date.now() - began) / 1000;
    await new Promise((r) => setTimeout(r, 50));
    await worker.stop();
    for (const c of [shipper, carrier, staff]) expect(c!.got).toMatchObject([{ orderId, position: { speedKmh: 42, heading: 90 }, events: [{ type: 'arrived' }] }]);
    expect(stranger!.got).toEqual([]);
    expect(Object.keys(shipper!.got[0]!)).not.toContain('shipperId');
    expect(seconds).toBeLessThan(1);
  });
  it('refuses a missing or wrong sign-in, a driver and a company without approval', async () => {
    for (const token of ['', 'nonsense', m.man.token, (await w.company('shipper', 'pending')).token]) expect((await connect(token)).error).toBe('unauthorized');
  });
});

describe('keeping 90 days', () => {
  it('moves older days to a file, then deletes them, and keeps the rest', async () => {
    const { orderId } = await m.trip('in_transit');
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
    for (const n of [89, 91]) {
      await w.db.pool.query('select tracking.ensure_ping_partitions($1, $1)', [day(n)]);
      await w.db.pool.query('insert into tracking.pings (order_id, recorded_at, lat, lng) values ($1, $2, 24.5, 46.5)', [orderId, `${day(n)}T10:00:00Z`]);
    }
    const name = `pings_${day(91).replaceAll('-', '')}`;
    expect(await new RetentionJob(w.db).run()).toEqual({ archived: [name] });
    expect(await count(w.db, 'tracking.pings')).toBe(1);
    const file = `./storage-test/archive/${name}.csv.gz`;
    expect(existsSync(file)).toBe(true);
    expect(gunzipSync(readFileSync(file)).toString()).toContain(`${orderId},${day(91)}T10:00:00.000Z,24.5,46.5`);
    expect((await new RetentionJob(w.db).run()).archived).toEqual([]);
    rmSync('./storage-test/archive', { recursive: true });
    await w.db.pool.query(`drop table tracking.pings_${day(89).replaceAll('-', '')}`);
  });
  it('always has a partition ready for the next week', async () => {
    const { rows } = await w.db.q.execute<{ n: number }>(sql`select count(*)::int as n from generate_series(current_date, current_date + 7, '1 day') d where to_regclass('tracking.pings_' || to_char(d, 'YYYYMMDD')) is not null`);
    expect(rows[0]!.n).toBe(8);
  });
});
