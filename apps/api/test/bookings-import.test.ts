import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { HEADER } from '../src/bookings/import';
import { count, JEDDAH, reset, startApp, World } from './helpers';

let w: World;
let m: Awaited<ReturnType<World['market']>>;
beforeAll(async () => { w = await startApp(); });
beforeEach(async () => { await reset(w.db); m = await w.market(); });
afterAll(() => w.stop());

/** Two days from now, written the way a person in Riyadh types it. */
const local = (days: number, hour: string) => `${new Date(Date.now() + days * 86_400_000 + 3 * 3_600_000).toISOString().slice(0, 10)} ${hour}`;
const file = (...rows: (string | number)[][]) => [HEADER, ...rows].map((r) => r.map((c) => `"${c}"`).join()).join('\r\n');
const row = (ref: string, over: Partial<Record<string, string | number>> = {}) => HEADER.map((h) => ({ ref, pickup: m.from.name, delivery: m.to.name, receiverName: 'هدى', receiverPhone: '0555123456', vehicleType: 'flatbed', vehicles: 1, goods: 'Pumps', weightKg: 5000, pickupAt: local(3, '08:00'), closesAt: local(2, '18:00'), sku: m.item.sku, quantity: 2, ...over })[h] ?? '');

it('makes bookings with several products and stops, or only checks the file', async () => {
  const shop = await w.location(m.shipper.company.id, JEDDAH, { lat: 21.6, lng: 39.2 });
  const csv = file(row('A', { vehicles: 2 }), row('A', { delivery: shop.name, quantity: 3 }), row('B', { sku: '', quantity: '' }));
  const check = (await m.shipper.api('post', '/bookings/import', { csv, check: true }, 200)).body;
  expect(check).toMatchObject({ saved: false, bookings: [{ ref: 'A', number: null, stops: 3, vehicles: 2, totalHalalas: 645_150 }, { ref: 'B', stops: 2, totalHalalas: 303_600 }] }); // (2400 + 150) × 2 × 1.1 × 1.15
  expect(await count(w.db, 'bookings')).toBe(0);
  const done = (await m.shipper.api('post', '/bookings/import', { csv }, 200)).body;
  expect(done.saved).toBe(true);
  expect(done.bookings.every((b: { number: string }) => b.number.startsWith('RFB-'))).toBe(true);
  expect(await count(w.db, 'packages')).toBe(11); // two trucks with 5 packages, and one load without products
  const { items } = (await m.shipper.api('get', '/bookings')).body;
  expect(items[0].pickupAt).toBe(new Date(`${local(3, '08:00').replace(' ', 'T')}:00+03:00`).toISOString());
});
it('lists every problem with its row and saves nothing', async () => {
  const csv = file(row('A'), row('B', { pickup: 'Nowhere', weightKg: 'heavy' }), row('C', { sku: 'NONE', pickupAt: 'tomorrow' }));
  const r = await m.shipper.api('post', '/bookings/import', { csv }, 400);
  expect(r.body.details.map((d: { row: number; field: string }) => `${d.row} ${d.field}`)).toEqual(['3 pickup', '3 weightKg', '4 pickupAt', '4 sku']);
  const late = await m.shipper.api('post', '/bookings/import', { csv: file(row('A'), row('B', { closesAt: local(4, '08:00') })) }, 400);
  expect(late.body.details).toMatchObject([{ row: 3, field: 'closesAt' }]);
  expect(await count(w.db, 'bookings')).toBe(0);
  await m.carrier.api('post', '/bookings/import', { csv }, 403);
});
it('keeps a person blocked by staff blocked, and a group that an open booking uses', async () => {
  const member = await w.signIn(await w.user('shipper_member', m.shipper.company.id)), staff = await w.staff();
  await staff.api('patch', `/admin/users/${member.user.id}`, { isActive: false });
  expect((await m.shipper.api('patch', `/companies/${m.shipper.company.id}/members/${member.user.id}`, { isActive: true }, 409)).body.code).toBe('blocked_by_staff');
  const g = (await m.shipper.api('post', '/carrier-groups', { name: 'West', carrierIds: [m.carrier.company.id] }, 201)).body;
  const b = await m.book({ visibility: 'groups', groupIds: [g.id] });
  expect((await m.shipper.api('delete', `/carrier-groups/${g.id}`, undefined, 409)).body.code).toBe('in_use');
  await m.shipper.api('post', `/bookings/${b.id}/cancel`, { reason: 'Changed my mind' }, 200);
  await m.shipper.api('delete', `/carrier-groups/${g.id}`);
});
