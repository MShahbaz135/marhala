import { eq, sql } from 'drizzle-orm';
import * as t from '../src/db/schema';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { DAMMAM, reset, startApp, World } from './helpers';

let w: World;
beforeAll(async () => { w = await startApp(); });
beforeEach(() => reset(w.db));
afterAll(() => w.stop());

it('the control board counts what needs attention', async () => {
  const m = await w.market(), staff = await w.staff('staff_agent');
  await w.company('carrier', 'pending');
  const far = await w.location(m.shipper.company.id, DAMMAM);
  await m.book({ stops: m.stops(far.id) });
  await m.trip('accepted');
  const { orderId } = await m.trip('driver_accepted');
  const soon = await m.book();
  await w.db.q.execute(sql`update bookings set closes_at = now() + interval '30 minutes' where id = ${soon.id}`);
  const board = async () => (await staff.api('get', '/admin/control-board')).body;
  expect(await board()).toEqual({ companiesWaiting: 1, bookingsWithoutPrice: 1, bookingsClosingSoon: 1, ordersWithoutDriver: 1, tripsActive: 1, tripsNoSignal: 0, finishedToday: 0 });
  await w.db.q.execute(sql`update orders set accepted_at = now() - interval '11 minutes' where id = ${orderId}`);
  expect((await board()).tripsNoSignal).toBe(1);
});
it('finds users, and treats % and _ as normal letters', async () => {
  const staff = await w.staff('staff_agent'), shipper = await w.company('shipper');
  const find = async (q: string) => (await staff.api('get', `/admin/users?search=${encodeURIComponent(q)}`)).body.items;
  expect(await find(shipper.company.nameAr)).toMatchObject([{ id: shipper.user.id, companyName: shipper.company.nameEn }]);
  expect(await find('%')).toEqual([]);
  expect(await find('_')).toEqual([]);
  expect(JSON.stringify(await find('User'))).not.toContain('argon2');
});
it('the activity log and the messages are for admins, newest first, page by page', async () => {
  const m = await w.market(), admin = await w.staff();
  for (let i = 0; i < 5; i++) { const b = await m.book(); await m.shipper.api('post', `/bookings/${b.id}/cancel`, { reason: `Number ${i}` }, 200); }
  const seen: string[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: { data: { reason: string } }[]; nextCursor: string | null } = (await admin.api('get', `/admin/activity-log?entity=booking&limit=2${cursor ? `&cursor=${cursor}` : ''}`)).body;
    seen.push(...page.items.map((i) => i.data.reason)); cursor = page.nextCursor;
  } while (cursor);
  expect(seen).toEqual([4, 3, 2, 1, 0].map((i) => `Number ${i}`));
  expect((await admin.api('get', `/admin/outbox?recipient=${encodeURIComponent(admin.user.phone)}`)).body.items[0].template).toBe('login_code');
  const agent = await w.staff('staff_agent');
  await agent.api('get', '/admin/activity-log');
  await w.db.q.update(t.users).set({ permissions: ['pricing:write'] }).where(eq(t.users.id, agent.user.id));
  await agent.api('get', '/admin/activity-log', undefined, 403); // the permission is taken away at once
});
it('messages use the brand name from the brand folder', async () => {
  const { brand } = await import('@freight/brand');
  const admin = await w.staff();
  expect((await admin.api('get', '/admin/outbox')).body.items[0].body).toContain(brand.name.en);
});

it('local messages are found by the login as it was typed', async () => {
  const s = await w.staff(), local = `0${s.user.phone.slice(4)}`;
  await w.db.q.update(t.users).set({ email: 'Mona@example.com' }).where(eq(t.users.id, s.user.id));
  for (const typed of [s.user.phone, local, 'mona@example.com']) expect((await s.api('get', `/admin/outbox?recipient=${encodeURIComponent(typed)}`)).body.items[0]?.template, typed).toBe('login_code');
});

it('people are found by a local phone number, and the activity log names who and what', async () => {
  const s = await w.staff(), c = await w.company('carrier');
  expect((await s.api('get', `/admin/users?search=0${c.user.phone.slice(4)}`)).body.items.map((x: { id: string }) => x.id)).toEqual([c.user.id]);
  await s.api('post', `/auth/login-as/${c.user.id}`, { reason: 'He asked for help' }, 200);
  expect((await s.api('get', '/admin/activity-log')).body.items[0]).toMatchObject({ action: 'login_as', subject: { nameEn: c.user.fullName } });
});
