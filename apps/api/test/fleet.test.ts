import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { todayInRiyadh } from '../src/common/numbers';
import * as t from '../src/db/schema';
import { PASSWORD, startApp, World } from './helpers';

let w: World;
let staff: Awaited<ReturnType<World['staff']>>;
let carrier: Awaited<ReturnType<World['company']>>;
let other: Awaited<ReturnType<World['company']>>;
let shipper: Awaited<ReturnType<World['company']>>;
beforeAll(async () => {
  w = await startApp();
  staff = await w.staff();
  carrier = await w.company('carrier');
  other = await w.company('carrier');
  shipper = await w.company('shipper');
});
afterAll(() => w.stop());

type Api = Awaited<ReturnType<World['staff']>>['api'];
async function all(api: Api, path: string) {
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const { body }: { body: { items: { id: string }[]; nextCursor: string | null } } = await api('get', `${path}${path.includes('?') ? '&' : '?'}limit=2${cursor ? `&cursor=${cursor}` : ''}`);
    ids.push(...body.items.map((i) => i.id));
    cursor = body.nextCursor;
  } while (cursor);
  return ids;
}
const day = (offset: number) => new Date(Date.parse(todayInRiyadh()) + offset * 86_400_000).toISOString().slice(0, 10);
const driver = (n: number, over: object = {}) => ({ fullName: `Fahad ${n}`, phone: `05022200${String(n).padStart(2, '0')}`, nationalId: `20000000${String(n).padStart(2, '0')}`, licenseNumber: `LIC-${n}`, licenseExpiresOn: '2030-01-01', password: PASSWORD, ...over });
const truck = (plate: string, over: object = {}) => ({ plate, type: 'box', capacityKg: 5000, registrationExpiresOn: '2030-01-01', ...over });

describe('drivers', () => {
  it('creates the sign-in and the driver together', async () => {
    const { body } = await carrier.api('post', '/drivers', driver(1, { licenseExpiresOn: day(0) }), 201);
    expect(body).toMatchObject({ companyId: carrier.company.id, phone: '+966502220001', isActive: true });
    const [user] = await w.db.q.select().from(t.users).where(eq(t.users.id, body.userId));
    expect(user).toMatchObject({ role: 'driver', companyId: carrier.company.id });
    await w.signIn({ phone: body.phone });
    // The same national ID fails on the second insert, so the user must be rolled back too.
    expect((await carrier.api('post', '/drivers', driver(2, { nationalId: body.nationalId }), 409)).body.code).toBe('already_exists');
    expect(await w.db.q.select().from(t.users).where(eq(t.users.phone, '+966502220002'))).toEqual([]);
    await carrier.api('post', '/drivers', driver(1, { nationalId: '2999999999' }), 409);
  });

  it('refuses wrong values and wrong callers', async () => {
    for (const bad of [{ nationalId: '3000000000' }, { nationalId: '100000000' }, { licenseExpiresOn: day(-1) }, { password: 'short' }, { phone: '12' }]) await carrier.api('post', '/drivers', driver(3, bad), 400);
    await shipper.api('post', '/drivers', driver(3), 403);
    await staff.api('post', '/drivers', driver(3), 400); // staff must say for which carrier: test/access.test.ts
    await shipper.api('get', '/drivers', undefined, 403);
    await w.guest('get', '/drivers', undefined, 401);
    const waiting = await w.company('carrier', 'pending');
    expect((await waiting.api('get', '/drivers', undefined, 403)).body.code).toBe('company_not_approved');
  });

  it('shows a carrier only its own, pages once each, and searches literally', async () => {
    const mine = await w.company('carrier');
    const ids: string[] = [];
    for (const n of [10, 11, 12, 13, 14]) ids.push((await mine.api('post', '/drivers', driver(n), 201)).body.id);
    await mine.api('patch', `/drivers/${ids[0]}`, { isActive: false });
    await mine.api('patch', `/drivers/${ids[1]}`, { fullName: `سعيد "A_%" O'B` });
    expect(await all(mine.api, '/drivers')).toEqual([...ids].reverse());
    expect(await all(mine.api, '/drivers?active=false')).toEqual([ids[0]]);
    expect(await all(mine.api, '/drivers?active=true')).toHaveLength(4);
    for (const text of ['سعيد', '%', '_', '"', "O'B"]) expect(await all(mine.api, `/drivers?search=${encodeURIComponent(text)}`), text).toEqual([ids[1]]);
    expect((await staff.api('get', `/drivers/${ids[0]}`)).body.id).toBe(ids[0]);
    expect(await all(staff.api, '/drivers')).toEqual(expect.arrayContaining(ids));
    await other.api('get', `/drivers/${ids[0]}`, undefined, 404);
    await other.api('patch', `/drivers/${ids[0]}`, { isActive: true }, 404);
    expect(await all(other.api, '/drivers')).toEqual([]);
    await mine.api('get', `/drivers/${randomUUID()}`, undefined, 404);
    await mine.api('get', '/drivers/abc', undefined, 404);
  });

  it('changes a driver and the name of the sign-in', async () => {
    const man = await w.driver(carrier.company.id);
    const path = `/drivers/${man.driver.id}`;
    expect((await carrier.api('patch', path, { fullName: 'New Name', licenseNumber: 'Z9', licenseExpiresOn: day(5) })).body).toMatchObject({ fullName: 'New Name', licenseNumber: 'Z9', licenseExpiresOn: day(5) });
    const [user] = await w.db.q.select().from(t.users).where(eq(t.users.id, man.user.id));
    expect(user!.fullName).toBe('New Name');
    expect((await carrier.api('patch', path, {})).body.fullName).toBe('New Name');
    await carrier.api('patch', path, { licenseExpiresOn: day(-1) }, 400);
    await staff.api('patch', path, { isActive: false }, 400);
    await w.guest('patch', path, { isActive: false }, 401);
  });

  it('keeps a driver and truck on a trip active, and lists who is free', async () => {
    const m = await w.market();
    const free = await w.driver(m.carrier.company.id);
    await w.driver(m.carrier.company.id, { licenseExpiresOn: day(-1) });
    await w.driver(m.carrier.company.id, { isActive: true }).then((d) => m.carrier.api('patch', `/drivers/${d.driver.id}`, { isActive: false }));
    const available = async () => (await m.carrier.api('get', '/drivers/available?orderId=ignored')).body.items as { id: string; assignedCount: number }[];
    const counts = async () => Object.fromEntries((await available()).map((d) => [d.id, d.assignedCount]));

    const { orderId } = await m.trip('assigned');
    expect(await counts()).toEqual({ [m.man.driver.id]: 1, [free.driver.id]: 0 });
    await m.man.api('post', `/driver/orders/${orderId}/accept`, undefined, 200);
    expect(await counts()).toEqual({ [free.driver.id]: 0 });
    expect((await m.carrier.api('patch', `/drivers/${m.man.driver.id}`, { isActive: false }, 409)).body.code).toBe('driver_busy');
    expect((await m.carrier.api('patch', `/vehicles/${m.truck.id}`, { isActive: false }, 409)).body.code).toBe('not_available');
    await m.carrier.api('patch', `/drivers/${m.man.driver.id}`, { licenseNumber: 'still editable' });
    await m.shipper.api('get', '/drivers/available', undefined, 403);
    await staff.api('get', '/drivers/available', undefined, 400);
    await w.guest('get', '/drivers/available', undefined, 401);
  });
});

describe('vehicles', () => {
  it('tidies the plate, keeps it unique and checks the values', async () => {
    const { body } = await carrier.api('post', '/vehicles', truck('  abc   123 '), 201);
    expect(body).toMatchObject({ plate: 'ABC 123', companyId: carrier.company.id, isActive: true });
    expect((await other.api('post', '/vehicles', truck('ABC 123'), 409)).body.code).toBe('already_exists');
    await carrier.api('post', '/vehicles', truck('MIN 1', { capacityKg: 100, registrationExpiresOn: day(0) }), 201);
    await carrier.api('post', '/vehicles', truck('MAX 1', { capacityKg: 100_000 }), 201);
    for (const bad of [{ capacityKg: 99 }, { capacityKg: 100_001 }, { type: 'bus' }, { registrationExpiresOn: day(-1) }, { plate: '   ' }]) await carrier.api('post', '/vehicles', truck('BAD 1', bad), 400);
    const changed = await carrier.api('patch', `/vehicles/${body.id}`, { plate: 'xyz  9', capacityKg: 700, type: 'reefer', isActive: false });
    expect(changed.body).toMatchObject({ plate: 'XYZ 9', capacityKg: 700, type: 'reefer', isActive: false });
    expect((await carrier.api('patch', `/vehicles/${body.id}`, {})).body.plate).toBe('XYZ 9');
    await carrier.api('patch', `/vehicles/${body.id}`, { plate: 'min 1' }, 409);
  });

  it('keeps fleets apart, and staff change one only for its carrier', async () => {
    const mine = await w.company('carrier');
    const ids: string[] = [];
    for (const n of [1, 2, 3, 4, 5]) ids.push((await mine.api('post', '/vehicles', truck(`أ ب ${n}`), 201)).body.id);
    expect(await all(mine.api, '/vehicles')).toEqual([...ids].reverse());
    expect(await all(mine.api, `/vehicles?search=${encodeURIComponent('أ ب 3')}`)).toEqual([ids[2]]);
    expect(await all(mine.api, '/vehicles?search=%25')).toEqual([]);
    expect(await all(mine.api, '/vehicles?search=_')).toEqual([]);
    expect((await staff.api('get', `/vehicles/${ids[0]}`)).body.id).toBe(ids[0]);
    await other.api('get', `/vehicles/${ids[0]}`, undefined, 404);
    await other.api('patch', `/vehicles/${ids[0]}`, { isActive: false }, 404);
    await staff.api('post', '/vehicles', truck('STAFF 1'), 400);
    await staff.api('patch', `/vehicles/${ids[0]}`, { isActive: false }, 400);
    expect((await staff.api('patch', `/vehicles/${ids[0]}?companyId=${mine.company.id}`, { isActive: false })).body.isActive).toBe(false);
    await shipper.api('get', '/vehicles', undefined, 403);
    await w.guest('get', '/vehicles', undefined, 401);
    await w.guest('post', '/vehicles', truck('NONE 1'), 401);
  });
});
