import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as t from '../src/db/schema';
import { count, JPEG, PLACE, reset, startApp, World } from './helpers';

let w: World;
type Market = Awaited<ReturnType<World['market']>>;
let m: Market;
beforeAll(async () => { w = await startApp(); });
beforeEach(async () => { await reset(w.db); m = await w.market(); });
afterAll(() => w.stop());

const now = () => new Date().toISOString();
const complete = async (stopId: string, at: object, over: object = {}, expected = 200) =>
  m.man.api('post', `/driver/stops/${stopId}/complete`, { photoIds: [await w.upload(m.man.token)], signatureId: await w.upload(m.man.token), receivedBy: 'Huda Omar', ...at, completedAt: now(), ...over }, expected);

describe('assigning', () => {
  it('sends the driver a message in his language', async () => {
    const arabic = await w.driver(m.carrier.company.id);
    await w.db.q.update(t.users).set({ locale: 'ar' }).where(eq(t.users.id, arabic.user.id));
    const { orderId } = await m.trip('accepted');
    const o = (await m.carrier.api('post', `/orders/${orderId}/assign`, { driverId: arabic.driver.id, vehicleId: m.truck.id }, 200)).body;
    expect(o).toMatchObject({ status: 'assigned', driver: { fullName: arabic.driver.fullName }, vehicle: { plate: m.truck.plate } });
    const [msg] = await w.db.q.select().from(t.outbox).where(eq(t.outbox.template, 'driver_assigned'));
    expect(msg).toMatchObject({ channel: 'push', locale: 'ar', body: 'لديك رحلة جديدة: ORD0000001.' });
  });
  it('checks licences, truck type, size, owner and state', async () => {
    const { orderId } = await m.trip('accepted');
    const c = m.carrier.company.id, other = await w.company('carrier');
    const cases: [object, string][] = [
      [{ driverId: (await w.driver(c, { licenseExpiresOn: '2020-01-01' })).driver.id, vehicleId: m.truck.id }, 'document_expired'],
      [{ driverId: m.man.driver.id, vehicleId: (await w.vehicle(c, { registrationExpiresOn: '2020-01-01' })).id }, 'document_expired'],
      [{ driverId: m.man.driver.id, vehicleId: (await w.vehicle(c, { type: 'reefer' })).id }, 'not_available'],
      [{ driverId: m.man.driver.id, vehicleId: (await w.vehicle(c, { capacityKg: 4999 })).id }, 'not_available'],
      [{ driverId: m.man.driver.id, vehicleId: (await w.vehicle(c, { isActive: false })).id }, 'not_available'],
      [{ driverId: (await w.driver(other.company.id)).driver.id, vehicleId: m.truck.id }, 'not_found'],
      [{ driverId: m.man.driver.id, vehicleId: (await w.vehicle(other.company.id)).id }, 'not_found'],
    ];
    for (const [body, code] of cases) expect((await m.carrier.api('post', `/orders/${orderId}/assign`, body)).body.code).toBe(code);
    await other.api('post', `/orders/${orderId}/assign`, { driverId: m.man.driver.id, vehicleId: m.truck.id }, 404);
  });
  it('can change the driver until loading starts', async () => {
    const second = await w.driver(m.carrier.company.id);
    const { orderId } = await m.trip('driver_accepted');
    const o = (await m.carrier.api('post', `/orders/${orderId}/assign`, { driverId: second.driver.id, vehicleId: m.truck.id }, 200)).body;
    expect(o.status).toBe('assigned');
    await m.man.api('get', `/orders/${orderId}`, undefined, 404); // the first driver no longer sees it
    const loading = await m.trip('loading');
    await m.carrier.api('post', `/orders/${loading.orderId}/assign`, { driverId: second.driver.id, vehicleId: m.truck.id }, 409);
  });
});

describe('the driver', () => {
  it('sees waiting trips, may decline one, and the carrier can assign again', async () => {
    const { orderId } = await m.trip('assigned');
    expect((await m.man.api('get', '/driver/trip')).body).toMatchObject({ active: null, waiting: [{ id: orderId }] });
    await m.man.api('post', `/driver/orders/${orderId}/decline`, { reason: 'I am ill' }, 200);
    expect((await m.carrier.api('get', `/orders/${orderId}`)).body).toMatchObject({ status: 'created', driver: null });
    await m.carrier.api('post', `/orders/${orderId}/assign`, { driverId: m.man.driver.id, vehicleId: m.truck.id }, 200);
  });
  it('has only one active trip, also when two are accepted at the same moment', async () => {
    const truck2 = await w.vehicle(m.carrier.company.id);
    const a = await m.trip('accepted'), b = await m.trip('accepted');
    await m.carrier.api('post', `/orders/${a.orderId}/assign`, { driverId: m.man.driver.id, vehicleId: m.truck.id }, 200);
    await m.carrier.api('post', `/orders/${b.orderId}/assign`, { driverId: m.man.driver.id, vehicleId: truck2.id }, 200);
    const both = await Promise.all([a, b].map((x) => m.man.api('post', `/driver/orders/${x.orderId}/accept`)));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(both.find((r) => r.status === 409)!.body.code).toBe('driver_busy');
  });
  it('cannot take a truck that is already on a trip', async () => {
    await m.trip('driver_accepted');
    const second = await w.driver(m.carrier.company.id);
    const { orderId } = await m.trip('accepted');
    await m.carrier.api('post', `/orders/${orderId}/assign`, { driverId: second.driver.id, vehicleId: m.truck.id }, 200);
    expect((await second.api('post', `/driver/orders/${orderId}/accept`, undefined, 409)).body.code).toBe('not_available');
  });
  it('is never switched off in the same moment that he accepts', async () => {
    for (let i = 0; i < 6; i++) {
      await reset(w.db); m = await w.market();
      const { orderId } = await m.trip('assigned');
      const [accept, off] = await Promise.all([m.man.api('post', `/driver/orders/${orderId}/accept`), m.carrier.api('patch', `/drivers/${m.man.driver.id}`, { isActive: false }, undefined)]);
      expect([accept.status === 200, off.status === 200].filter(Boolean)).toHaveLength(1);
    }
  });
  it('cannot see or touch the trip of another driver', async () => {
    const { orderId, order } = await m.trip('driver_accepted');
    const other = await w.driver(m.carrier.company.id);
    await other.api('get', `/orders/${orderId}`, undefined, 404);
    await other.api('post', `/driver/orders/${orderId}/accept`, undefined, 404);
    await other.api('post', `/driver/orders/${orderId}/scans`, { scans: [{ clientKey: randomUUID(), code: order.packages[0].code, stage: 'pickup', ...PLACE.riyadh, scannedAt: now() }] }, 404);
    await other.api('post', `/driver/stops/${order.stops[0].id}/complete`, { photoIds: [await w.upload(other.token)], ...PLACE.riyadh, completedAt: now() }, 404);
  });
});

describe('a carrier that staff reject during a trip', () => {
  it('can still finish the delivery, but cannot start a new trip', async () => {
    const { orderId, order } = await m.trip('in_transit');
    await (await w.staff()).api('post', `/companies/${m.carrier.company.id}/reject`, { reason: 'Licence problem' }, 200);
    await m.man.api('get', '/driver/trip');
    await m.man.api('post', '/driver/locations', { orderId, pings: [{ ...PLACE.jeddah, recordedAt: now() }] }, 202);
    await w.scan(m.man, orderId, order.packages.map((p: { code: string }) => ({ code: p.code, stage: 'delivery', ...PLACE.jeddah })));
    expect((await complete(order.stops[1].id, PLACE.jeddah)).body.status).toBe('delivered');
    expect((await m.man.api('post', `/driver/orders/${orderId}/accept`, undefined, 403)).body.code).toBe('company_not_approved');
    await m.carrier.api('get', '/bookings/open', undefined, 403);
  });
});

describe('scanning', () => {
  it('counts a scan once, however often the phone sends it', async () => {
    const { orderId, order } = await m.trip('driver_accepted');
    const one = { clientKey: randomUUID(), code: order.packages[0].code, stage: 'pickup', ...PLACE.riyadh };
    const first = await Promise.all([1, 2, 3, 4].map(() => w.scan(m.man, orderId, [one])));
    expect(first.flat().map((r) => r.result).sort()).toEqual(['repeated', 'repeated', 'repeated', 'saved']);
    expect(await count(w.db, 'package_scans')).toBe(1);
  });
  it('handles each scan alone, so one wrong code does not block the rest', async () => {
    const { orderId, order } = await m.trip('driver_accepted');
    const [a, b] = order.packages;
    const r = await w.scan(m.man, orderId, [
      { code: a.code, stage: 'pickup', ...PLACE.riyadh }, { code: 'ORD9999999.001', stage: 'pickup', ...PLACE.riyadh },
      { code: b.code.toLowerCase(), stage: 'pickup', ...PLACE.riyadh }, { code: b.code, stage: 'pickup', ...PLACE.jeddah }, { code: a.code, stage: 'delivery', ...PLACE.jeddah },
    ]);
    expect(r.map((x) => x.error?.code ?? x.result)).toEqual(['saved', 'not_found', 'saved', 'outside_geofence', 'wrong_step']);
  });
  it('needs the photo or note that the reason asks for', async () => {
    const { orderId, order } = await m.trip('in_transit');
    const at = { code: order.packages[0].code, stage: 'delivery', ...PLACE.jeddah };
    const photoId = await w.upload(m.man.token);
    const try1 = async (over: object) => { const [r] = await w.scan(m.man, orderId, [{ ...at, ...over }]); return r!.error?.code ?? r!.result; };
    expect(await try1({ reasonCode: 'DL_DAMAGED' })).toBe('photo_required');
    expect(await try1({ reasonCode: 'DL_REFUSED' })).toBe('note_required');
    expect(await try1({ reasonCode: 'PU_DAMAGED', photoId })).toBe('not_found'); // a pickup reason at delivery
    expect(await try1({ reasonCode: 'DL_DAMAGED', photoId: await w.upload(m.shipper.token) })).toBe('not_found'); // not the driver's photo
    expect(await try1({ reasonCode: 'DL_DAMAGED', photoId })).toBe('saved');
    expect(await try1({})).toBe('saved'); // a correction is a new row
    expect((await m.shipper.api('get', `/orders/${orderId}`)).body.packages[0]).toMatchObject({ deliveryStatus: 'delivered', deliveryReason: null });
    expect(await count(w.db, "package_scans where stage = 'delivery'")).toBe(2);
  });
  it('keeps the real scan time of an offline scan, but not a time in the future', async () => {
    const { orderId, order } = await m.trip('driver_accepted');
    const earlier = new Date(Date.now() - 40 * 60_000).toISOString(), later = new Date(Date.now() + 86_400_000).toISOString();
    await w.scan(m.man, orderId, [{ code: order.packages[0].code, stage: 'pickup', ...PLACE.riyadh, scannedAt: earlier }, { code: order.packages[1].code, stage: 'pickup', ...PLACE.riyadh, scannedAt: later }]);
    const rows = await w.db.q.select().from(t.packageScans).orderBy(t.packageScans.scannedAt);
    expect(rows[0]!.scannedAt.toISOString()).toBe(earlier);
    expect(rows[1]!.scannedAt.getTime()).toBeLessThanOrEqual(Date.now());
  });
});

describe('finishing stops', () => {
  it('needs every package, a photo and the right place before the truck leaves', async () => {
    const { orderId, order } = await m.trip('driver_accepted');
    const pickup = order.stops[0].id;
    expect((await complete(pickup, PLACE.riyadh, {}, 409)).body.code).toBe('wrong_step'); // nothing scanned
    await w.scan(m.man, orderId, [{ code: order.packages[0].code, stage: 'pickup', ...PLACE.riyadh }]);
    expect((await complete(pickup, PLACE.riyadh, {}, 409)).body).toMatchObject({ code: 'packages_open', details: { open: 2 } });
    await w.scan(m.man, orderId, order.packages.slice(1).map((p: { code: string }) => ({ code: p.code, stage: 'pickup', ...PLACE.riyadh, reasonCode: 'PU_NOT_READY' })));
    await complete(pickup, PLACE.riyadh, { photoIds: [] }, 400);
    expect((await complete(pickup, PLACE.jeddah, {}, 409)).body.code).toBe('outside_geofence');
    expect((await complete(order.stops[1].id, PLACE.jeddah, {}, 409)).body.code).toBe('wrong_step'); // delivery before pickup
    expect((await complete(pickup, PLACE.riyadh)).body.status).toBe('in_transit');
  });
  it('does not let an empty truck leave', async () => {
    const { orderId, order } = await m.trip('driver_accepted');
    await w.scan(m.man, orderId, order.packages.map((p: { code: string }) => ({ code: p.code, stage: 'pickup', ...PLACE.riyadh, reasonCode: 'PU_NOT_FOUND' })));
    expect((await complete(order.stops[0].id, PLACE.riyadh, {}, 409)).body.code).toBe('wrong_step');
  });
  it('delivers everything: order, booking, proof and message are finished together', async () => {
    const { orderId, order, booking } = await m.trip('in_transit');
    await w.scan(m.man, orderId, order.packages.map((p: { code: string }) => ({ code: p.code, stage: 'delivery', ...PLACE.jeddah })));
    await complete(order.stops[1].id, PLACE.jeddah, { signatureId: undefined }, 400);
    await complete(order.stops[1].id, PLACE.jeddah, { receivedBy: undefined }, 400);
    const done = (await complete(order.stops[1].id, PLACE.jeddah)).body;
    expect(done).toMatchObject({ status: 'delivered', stops: [{}, { status: 'completed', receivedBy: 'Huda Omar' }] });
    expect(done.proofs.map((p: { kind: string }) => p.kind).sort()).toEqual(['photo', 'photo', 'signature']);
    expect((await m.shipper.api('get', `/bookings/${booking.id}`)).body.status).toBe('completed');
    expect(await count(w.db, "outbox where template = 'order_finished'")).toBe(1);
    // The phone lost the answer and sends it again.
    expect((await complete(order.stops[1].id, PLACE.jeddah)).body.status).toBe('delivered');
    expect(await count(w.db, 'proofs')).toBe(3);
    expect((await m.man.api('get', '/driver/trip')).body.active).toBeNull();
  });
  it.each([['partly_delivered', [undefined, 'DL_MISSING', undefined]], ['not_delivered', ['DL_MISSING', 'DL_MISSING', 'DL_MISSING']]])('ends as %s', async (status, reasons) => {
    const { orderId, order } = await m.trip('in_transit');
    await w.scan(m.man, orderId, order.packages.map((p: { code: string }, i: number) => ({ code: p.code, stage: 'delivery', ...PLACE.jeddah, reasonCode: reasons[i] })));
    expect((await complete(order.stops[1].id, PLACE.jeddah)).body.status).toBe(status);
  });
  it('finishes the booking only when the last truck is done', async () => {
    const { orderId, order, booking } = await m.trip('in_transit', { vehicleCount: 2, items: [] });
    await w.scan(m.man, orderId, [{ code: order.packages[0].code, stage: 'delivery', ...PLACE.jeddah }]);
    await complete(order.stops[1].id, PLACE.jeddah);
    expect((await m.shipper.api('get', `/bookings/${booking.id}`)).body).toMatchObject({ status: 'in_progress', orders: [{ status: 'delivered' }, { status: 'created' }] });
  });
});

describe('reading orders', () => {
  it('is only for the shipper, the carrier, the driver and staff', async () => {
    const { orderId } = await m.trip('assigned');
    for (const who of [m.shipper, m.carrier, m.man, await w.staff('staff_agent')]) await who.api('get', `/orders/${orderId}`);
    for (const who of [await w.company('shipper'), await w.company('carrier'), await w.driver(m.carrier.company.id)]) await who.api('get', `/orders/${orderId}`, undefined, 404);
    expect((await (await w.company('carrier')).api('get', '/orders')).body.items).toEqual([]);
    expect((await m.carrier.api('get', '/orders?status=assigned')).body.items).toMatchObject([{ id: orderId, plate: m.truck.plate }]);
    expect((await m.carrier.api('get', '/orders?active=true')).body.items).toEqual([]);
  });
  it('gives the list by page number for the web, and with a cursor for the phone', async () => {
    await m.trip('assigned', { vehicleCount: 4, items: [] }); await m.book({ items: [] });
    const list = async (query: string) => { const { body } = await m.shipper.api('get', `/orders?${query}`); return [body.total, body.items.map((o: { number: string }) => Number(o.number.slice(3))), body.nextCursor]; };
    expect(await list('limit=2&page=1')).toEqual([5, [5, 4], '4']);
    expect(await list('limit=2&page=2')).toEqual([5, [3, 2], '2']);
    expect(await list('limit=2&page=3')).toEqual([5, [1], null]);
    expect(await list('limit=2&page=9')).toEqual([5, [], null]);
    expect(await list('limit=2&cursor=4')).toEqual([5, [3, 2], '2']);
    expect(await list(`limit=2&page=1&search=${encodeURIComponent(m.truck.plate)}`)).toEqual([1, [1], null]);
    expect(await list('limit=2&page=2&status=created')).toEqual([4, [3, 2], null]);
    expect((await m.carrier.api('get', '/orders?page=1')).body.total).toBe(4);
    for (const wrong of ['page=0', 'page=1.5', 'page=x']) await m.shipper.api('get', `/orders?${wrong}`, undefined, 400);
  });
  it('shows the story in time order', async () => {
    const { orderId } = await m.trip('in_transit');
    const { items } = (await m.shipper.api('get', `/orders/${orderId}/timeline`)).body;
    expect(items.map((e: { type: string }) => e.type)).toEqual(['created', 'carrier_accepted', 'assigned', 'driver_accepted', 'loading_started', 'left_pickup']);
  });
  it('lists the reasons in both languages', async () => {
    const { items } = (await m.man.api('get', '/exception-reasons')).body;
    expect(items).toHaveLength(12);
    for (const r of items) expect(r.nameAr).toMatch(/[\u0600-\u06ff]/);
  });
});

describe('files', () => {
  it('come back exactly as sent, and only to people of that order', async () => {
    const { order } = await m.trip('in_transit');
    const { fileId } = order.proofs[0];
    for (const who of [m.shipper, m.carrier, m.man, await w.staff()]) {
      const res = await w.http.get(`/v1/files/${fileId}`).set('Authorization', `Bearer ${who.token}`).buffer(true).parse((r, done) => { const c: Buffer[] = []; r.on('data', (d: Buffer) => c.push(d)); r.on('end', () => done(null, Buffer.concat(c))); });
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/jpeg');
      expect(JPEG.equals(res.body)).toBe(true);
    }
    for (const who of [await w.company('shipper'), await w.company('carrier'), await w.driver(m.carrier.company.id)]) await who.api('get', `/files/${fileId}`, undefined, 404);
    await w.guest('get', `/files/${fileId}`, undefined, 401);
  });
  it('are refused when the content is not a photo or PDF, whatever the name says', async () => {
    const send = (content: Buffer) => w.http.post('/v1/files').set('Authorization', `Bearer ${m.shipper.token}`).attach('file', content, 'photo.jpg');
    expect((await send(Buffer.from('<html><script>alert(1)</script></html>'))).body.code).toBe('wrong_file');
    expect((await send(Buffer.concat([JPEG, Buffer.alloc(10 * 1024 * 1024)]))).body.code).toBe('wrong_file');
    expect((await w.http.post('/v1/files').set('Authorization', `Bearer ${m.shipper.token}`)).body.code).toBe('wrong_file');
  });
});
