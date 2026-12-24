import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApp, World } from './helpers';

let w: World;
let shipper: Awaited<ReturnType<World['company']>>;
let other: Awaited<ReturnType<World['company']>>;
let carrier: Awaited<ReturnType<World['company']>>;
beforeAll(async () => {
  w = await startApp();
  shipper = await w.company('shipper');
  other = await w.company('shipper');
  carrier = await w.company('carrier');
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
const place = (over: object = {}) => ({ name: 'Main warehouse', address: 'King Fahd Road', cityId: 1, lat: 24.7, lng: 46.7, ...over });
const save = async (over: object = {}) => (await shipper.api('post', '/locations', place(over), 201)).body;

describe('cities', () => {
  it('lists for everybody signed in, sorted by English name', async () => {
    const waiting = await w.company('shipper', 'pending');
    const man = await w.driver(carrier.company.id);
    const staff = await w.staff();
    for (const who of [waiting, man, staff, shipper]) {
      const names = (await who.api('get', '/cities')).body.items.map((c: { nameEn: string }) => c.nameEn);
      expect(names).toHaveLength(16);
      expect(names).toEqual([...names].sort());
    }
    await w.guest('get', '/cities'); // the sign-up page needs them
  });
});

describe('locations', () => {
  it('saves with default radii and optional fields', async () => {
    expect(await save()).toMatchObject({ innerRadiusM: 1000, outerRadiusM: 2000, polygon: null, contactName: null });
    const polygon = [{ lat: 24, lng: 46 }, { lat: 25, lng: 46 }, { lat: 25, lng: 47 }];
    const full = await save({ polygon, contactName: 'Sami', contactPhone: '0555123456', innerRadiusM: 50, outerRadiusM: 51 });
    expect(full).toMatchObject({ polygon, contactName: 'Sami', contactPhone: '+966555123456' });
    expect((await shipper.api('get', `/locations/${full.id}`)).body).toEqual(full);
  });

  it('refuses wrong values', async () => {
    const two = [{ lat: 24, lng: 46 }, { lat: 25, lng: 46 }];
    for (const bad of [{ innerRadiusM: 49 }, { innerRadiusM: 10_001, outerRadiusM: 20_000 }, { innerRadiusM: 2000 }, { outerRadiusM: 1000 }, { polygon: two }, { polygon: Array(101).fill(two[0]) }, { lat: 91 }, { name: '' }]) {
      await shipper.api('post', '/locations', place(bad), 400);
    }
    expect((await shipper.api('post', '/locations', place({ cityId: 999 }), 404)).body.code).toBe('not_found');
  });

  it('checks the radii after a change of only one of them, and keeps them on other changes', async () => {
    const l = await save({ innerRadiusM: 500, outerRadiusM: 800 });
    const path = `/locations/${l.id}`;
    await shipper.api('patch', path, { innerRadiusM: 800 }, 400);
    await shipper.api('patch', path, { outerRadiusM: 500 }, 400);
    expect((await shipper.api('patch', path, { name: 'Renamed' })).body).toMatchObject({ name: 'Renamed', innerRadiusM: 500, outerRadiusM: 800 });
    expect((await shipper.api('patch', path, { innerRadiusM: 700 })).body.innerRadiusM).toBe(700);
    expect((await shipper.api('patch', path, {})).body.name).toBe('Renamed');
    await shipper.api('patch', path, { cityId: 999 }, 404);
  });

  it('keeps companies apart and refuses other roles', async () => {
    const l = await save();
    const path = `/locations/${l.id}`;
    await other.api('get', path, undefined, 404);
    await other.api('patch', path, { name: 'Mine now' }, 404);
    await other.api('delete', path, undefined, 404);
    expect(await all(other.api, '/locations')).toEqual([]);
    await shipper.api('get', `/locations/${randomUUID()}`, undefined, 404);
    await carrier.api('get', '/locations', undefined, 403);
    await carrier.api('post', '/locations', place(), 403);
    await w.guest('get', '/locations', undefined, 401);
    await w.guest('delete', path, undefined, 401);
  });

  it('pages once each, filters by city and searches literally', async () => {
    const mine = await w.company('shipper');
    const ids: string[] = [];
    for (const [name, cityId] of [['One', 1], ['Two', 2], [`مستودع "A_%" O'B`, 1], ['Four', 1], ['Five', 1]] as const) ids.push((await mine.api('post', '/locations', place({ name, cityId }), 201)).body.id);
    expect(await all(mine.api, '/locations')).toEqual([...ids].reverse());
    expect(await all(mine.api, '/locations?cityId=2')).toEqual([ids[1]]);
    for (const text of ['مستودع', '%', '_', '"', "O'B"]) expect(await all(mine.api, `/locations?search=${encodeURIComponent(text)}`), text).toEqual([ids[2]]);
    expect(await all(mine.api, '/locations?search=fahd')).toHaveLength(5);
  });

  it('removes from lists and bookings, but old orders keep their copy', async () => {
    const m = await w.market();
    const booking = await m.book();
    const path = `/locations/${m.from.id}`;
    await m.shipper.api('delete', path);
    expect(await all(m.shipper.api, '/locations')).toEqual([m.to.id]);
    await m.shipper.api('get', path, undefined, 404);
    await m.shipper.api('patch', path, { name: 'Back again' }, 404);
    await m.shipper.api('delete', path, undefined, 404);
    await m.shipper.api('post', '/bookings', m.body(), 404);
    expect((await m.shipper.api('get', `/bookings/${booking.id}`)).body.stops[0].name).toBe(m.from.name);
  });
});
