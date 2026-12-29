import { nearestCity, splitAddress, wholeAddress } from '@freight/map-data';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as t from '../src/db/schema';
import { JEDDAH, PLACE, reset, RIYADH, startApp, World } from './helpers';

let w: World, m: Awaited<ReturnType<World['market']>>;
beforeAll(async () => { w = await startApp(); });
beforeEach(async () => { await reset(w.db); m = await w.market(); });
afterAll(() => w.stop());

const A = { address: 'Gate 4, Second Industrial City, Riyadh', lat: 24.57, lng: 46.86 }, B = { address: 'Shop 12, Al Rawdah Street, Jeddah', lat: 21.56, lng: 39.15 };
const from = (over: object = {}) => ({ kind: 'pickup', ...A, ...over }), to = (over: object = {}) => ({ kind: 'delivery', ...B, receiverName: 'Huda', receiverPhone: '0555123456', ...over });
const find = async (search: string, who: { api: World['guest'] } = m.shipper) => (await who.api('get', `/bookings/addresses?search=${encodeURIComponent(search)}`)).body.items as { address: string; lat: number; lng: number; receiverName: string | null }[];

describe('a booking with an open address', () => {
  it('keeps the address and the point, and the nearest city decides the price', async () => {
    const b = await m.book({ stops: [from(), to()], items: [] });
    expect(b).toMatchObject({ status: 'open', stops: [
      { locationId: null, name: 'Gate 4', address: 'Second Industrial City, Riyadh', cityId: RIYADH, lat: 24.57, lng: 46.86 },
      { locationId: null, name: 'Shop 12', address: 'Al Rawdah Street, Jeddah', cityId: JEDDAH, receiverName: 'Huda', receiverPhone: '+966555123456' }] });
    expect(b.price.freightHalalas).toBe((await m.book({ items: [] })).price.freightHalalas);
    expect(await w.db.q.select().from(t.locations).where(eq(t.locations.companyId, m.shipper.company.id))).toHaveLength(2); // no new saved place
  });
  it('gives the stop the usual circles, or those of a saved place on the same point', async () => {
    await w.location(m.shipper.company.id, RIYADH, { lat: A.lat, lng: A.lng }, { innerRadiusM: 300, outerRadiusM: 700 });
    const b = await m.book({ stops: [from(), to()], items: [] });
    const stops = await w.db.q.select().from(t.bookingStops).where(eq(t.bookingStops.bookingId, b.id)).orderBy(t.bookingStops.seq);
    expect(stops.map((s) => [s.innerRadiusM, s.outerRadiusM])).toEqual([[300, 700], [1000, 2000]]);
  });
  it('goes all the way to the driver', async () => {
    const { order } = await m.trip('driver_accepted', { stops: [from(PLACE.riyadh), to(PLACE.jeddah)] });
    expect(order.stops.map((s: { name: string }) => s.name)).toEqual(['Gate 4', 'Shop 12']);
  });
  it('says at the address what is missing', async () => {
    const cases: [object[], string, RegExp][] = [
      [[from({ address: undefined }), to()], 'stops.0.address', /Write an address/], [[from({ address: '  ' }), to()], 'stops.0.address', /Fill this in/],
      [[from({ lat: undefined }), to()], 'stops.0.address', /point on the map/], [[from({ lng: undefined }), to()], 'stops.0.address', /point on the map/],
      [[from(), to({ lat: A.lat, lng: A.lng })], 'stops.1.address', /same place/],
      [[from(), to({ receiverName: undefined })], 'stops.1.receiverName', /Who receives/], [[from(), to({ receiverPhone: undefined })], 'stops.1.receiverPhone', /Who receives/],
    ];
    for (const [stops, field, problem] of cases) {
      const [first] = (await m.shipper.api('post', '/bookings', m.body({ stops, items: [] }), 400)).body.details;
      expect(first.field, JSON.stringify(stops)).toBe(field); expect(first.problem).toMatch(problem);
    }
  });
});

describe('addresses used before', () => {
  it('finds them by any words in any order, each once, the newest first', async () => {
    await m.book({ stops: [from(), to()], items: [] }); await m.book({ stops: [from(), to({ address: 'Shop 14, Al Rawdah Street, Jeddah', lat: 21.561, receiverName: 'Omar' })], items: [] });
    expect((await find('rawdah shop')).map((a) => [a.address, a.receiverName])).toEqual([['Shop 14, Al Rawdah Street, Jeddah', 'Omar'], [B.address, 'Huda']]);
    expect(await find('industrial, gate')).toEqual([{ ...A, receiverName: null, receiverPhone: null }]);
    expect(await find('gate jeddah')).toEqual([]); expect(await find('')).toEqual([]); expect(await find('%')).toEqual([]);
  });
  it('does not show a saved place until it was used in a booking', async () => {
    expect(await find(m.from.name)).toEqual([]);
    await m.book();
    expect((await find(m.from.name)).map((a) => a.address)).toEqual([`${m.from.name}, ${m.from.address}`]);
  });
  it('never shows the addresses of another shipper, and staff choose the shipper', async () => {
    await m.book({ stops: [from(), to()], items: [] });
    expect(await find('gate', await w.company('shipper'))).toEqual([]);
    await m.carrier.api('get', '/bookings/addresses?search=gate', undefined, 403);
    const staff = await w.staff();
    expect((await staff.api('get', `/bookings/addresses?search=gate&companyId=${m.shipper.company.id}`)).body.items).toHaveLength(1);
  });
});

describe('one line of text', () => {
  const riyadh = { nameEn: 'Riyadh', nameAr: 'الرياض' };
  it('becomes a name and an address, and one line again', () => {
    for (const [whole, name, address, again] of [
      ['Gate 4, Second Industrial City, Riyadh', 'Gate 4', 'Second Industrial City, Riyadh', 'Gate 4, Second Industrial City, Riyadh'], ['12, King Fahd Road, Riyadh', '12 King Fahd Road', 'Riyadh', '12 King Fahd Road, Riyadh'],
      ['Main  warehouse', 'Main warehouse', 'Riyadh', 'Main warehouse, Riyadh'], ['مستودع ٤، المدينة الصناعية', 'مستودع ٤', 'المدينة الصناعية', 'مستودع ٤، المدينة الصناعية'], ['المستودع الرئيسي', 'المستودع الرئيسي', 'الرياض', 'المستودع الرئيسي، الرياض'], [',', ',', 'Riyadh', ',, Riyadh'],
    ]) { const s = splitAddress(whole!, riyadh); expect(s).toEqual({ name, address }); expect(wholeAddress(s)).toBe(again); }
  });
  it('finds the nearest city', () => {
    const list = [{ id: 1, ...PLACE.riyadh }, { id: 2, ...PLACE.jeddah }];
    expect(nearestCity(list, A)?.id).toBe(1); expect(nearestCity(list, B)?.id).toBe(2); expect(nearestCity([], A)).toBeUndefined();
  });
});
