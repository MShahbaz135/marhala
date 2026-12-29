import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as t from '../src/db/schema';
import { PASSWORD, startApp, World } from './helpers';

let w: World;
let staff: Awaited<ReturnType<World['staff']>>;
let shipper: Awaited<ReturnType<World['company']>>;
let other: Awaited<ReturnType<World['company']>>;
let carrier: Awaited<ReturnType<World['company']>>;
beforeAll(async () => {
  w = await startApp();
  staff = await w.staff();
  shipper = await w.company('shipper');
  other = await w.company('shipper');
  carrier = await w.company('carrier');
});
afterAll(() => w.stop());

type Api = Awaited<ReturnType<World['staff']>>['api'];
async function all(api: Api, path: string, limit = 2) {
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const { body }: { body: { items: { id: string }[]; nextCursor: string | null } } = await api('get', `${path}${path.includes('?') ? '&' : '?'}limit=${limit}${cursor ? `&cursor=${cursor}` : ''}`);
    ids.push(...body.items.map((i) => i.id));
    cursor = body.nextCursor;
  } while (cursor);
  return ids;
}
const member = (n: number, over: object = {}) => ({ fullName: `Member ${n}`, phone: `05011100${String(n).padStart(2, '0')}`, email: `member${n}@example.com`, password: PASSWORD, role: 'member', ...over });
const status = async (id: string) => (await staff.api('get', `/companies/${id}`)).body.status;

describe('list and read', () => {
  it('lists for staff only, newest first, with filters and pages that return each row once', async () => {
    const rows = (await w.db.q.select({ id: t.companies.id }).from(t.companies)).map((r) => r.id);
    const ids = await all(staff.api, '/companies');
    expect(ids).toHaveLength(rows.length);
    expect(new Set(ids)).toEqual(new Set(rows));
    expect(ids[0]).toBe(carrier.company.id);
    expect(await all(staff.api, '/companies?kind=carrier&status=approved')).toEqual([carrier.company.id]);
    expect(await all(staff.api, `/companies?search=${shipper.company.crNumber}`)).toEqual([shipper.company.id]);
    await shipper.api('get', '/companies', undefined, 403);
    await w.guest('get', '/companies', undefined, 401);
    await staff.api('get', '/companies?cursor=nonsense', undefined, 400);
  });

  it('searches quotes, %, _ and Arabic as ordinary text', async () => {
    const odd = await w.company('shipper');
    await w.db.q.update(t.companies).set({ nameEn: `O'Neil "100%" a_b`, nameAr: 'مؤسسة النور' }).where(eq(t.companies.id, odd.company.id));
    for (const text of ["O'Neil", '"100%"', '%', '_', 'النور']) expect(await all(staff.api, `/companies?search=${encodeURIComponent(text)}`), text).toEqual([odd.company.id]);
    expect(await all(staff.api, `/companies?search=${encodeURIComponent('\\')}`)).toEqual([]);
  });

  it('shows a company to its members and staff, and hides it from others', async () => {
    const pending = await w.company('carrier', 'pending');
    const { body } = await pending.api('get', `/companies/${pending.company.id}`);
    expect(body).toMatchObject({ id: pending.company.id, documents: [] });
    await other.api('get', `/companies/${shipper.company.id}`, undefined, 404);
    await staff.api('get', `/companies/${randomUUID()}`, undefined, 404);
    await w.guest('get', `/companies/${shipper.company.id}`, undefined, 401);
    const man = await w.driver(carrier.company.id);
    await man.api('get', `/companies/${carrier.company.id}`, undefined, 403);
  });
});

describe('change, approve and reject', () => {
  it('changes allowed fields only', async () => {
    const path = `/companies/${shipper.company.id}`;
    const { body } = await shipper.api('patch', path, { nameEn: 'Fresh Foods', nameAr: 'الأغذية الطازجة', phone: '0501234567', email: 'NEW@Example.com', taxNumber: '300000000000003', cityId: 2, kind: 'carrier' });
    expect(body).toMatchObject({ nameEn: 'Fresh Foods', phone: '+966501234567', email: 'new@example.com', cityId: 2, crNumber: shipper.company.crNumber, kind: 'shipper', status: 'approved' });
    expect((await shipper.api('patch', path, {})).body.nameEn).toBe('Fresh Foods');
    await shipper.api('patch', path, { taxNumber: '1' }, 400);
    await shipper.api('patch', path, { cityId: 999 }, 404);
    await other.api('patch', path, { nameEn: 'Taken over' }, 404);
    expect((await staff.api('patch', path, { nameEn: 'By staff' })).body.nameEn).toBe('By staff');
    await w.guest('patch', path, { nameEn: 'By nobody' }, 401);
  });

  it('a rejected company that edits its data waits again', async () => {
    const c = await w.company('shipper', 'rejected');
    expect((await c.api('patch', `/companies/${c.company.id}`, { nameEn: 'Corrected name' })).body.status).toBe('pending');
  });

  it('approves from pending or rejected, sends the email and writes the log', async () => {
    const c = await w.company('shipper', 'pending');
    const path = `/companies/${c.company.id}`;
    await c.api('post', `${path}/approve`, undefined, 403);
    await w.guest('post', `${path}/approve`, undefined, 401);
    expect((await staff.api('post', `${path}/approve`, undefined, 200)).body.status).toBe('approved');
    expect((await staff.api('post', `${path}/approve`, undefined, 409)).body.code).toBe('wrong_step');
    const mail = await w.db.q.select().from(t.outbox).where(eq(t.outbox.recipient, c.company.email));
    expect(mail.map((m) => [m.channel, m.template])).toEqual([['email', 'company_approved']]);
    const log = await w.db.q.select().from(t.activityLog).where(eq(t.activityLog.entityId, c.company.id));
    expect(log.map((l) => l.action)).toEqual(['company_approved']);
    await staff.api('post', `/companies/${randomUUID()}/approve`, undefined, 404);

    const rejected = await w.company('shipper', 'rejected');
    await w.db.q.update(t.companies).set({ rejectionReason: 'Old reason' }).where(eq(t.companies.id, rejected.company.id));
    expect((await staff.api('post', `/companies/${rejected.company.id}/approve`, undefined, 200)).body).toMatchObject({ status: 'approved', rejectionReason: null });
  });

  it('rejects with a reason, and the company cannot book at once', async () => {
    const m = await w.market();
    await m.book();
    const path = `/companies/${m.shipper.company.id}/reject`;
    await staff.api('post', path, { reason: 'no' }, 400);
    await staff.api('post', path, { reason: 'x'.repeat(301) }, 400);
    await m.shipper.api('post', path, { reason: 'Documents missing' }, 403);
    await w.guest('post', path, { reason: 'Documents missing' }, 401);
    expect((await staff.api('post', path, { reason: 'Documents missing' }, 200)).body).toMatchObject({ status: 'rejected', rejectionReason: 'Documents missing' });
    expect((await m.shipper.api('post', '/bookings', m.body(), 403)).body.code).toBe('company_not_approved');
    expect((await staff.api('post', path, { reason: 'Documents missing' }, 409)).body.code).toBe('wrong_step');
    const [mail] = await w.db.q.select().from(t.outbox).where(and(eq(t.outbox.recipient, m.shipper.company.email), eq(t.outbox.template, 'company_rejected')));
    expect(mail!.body).toContain('Documents missing');
    const log = await w.db.q.select().from(t.activityLog).where(eq(t.activityLog.entityId, m.shipper.company.id));
    expect(log.map((l) => l.action)).toContain('company_rejected');
    expect(await status(m.shipper.company.id)).toBe('rejected');
    await staff.api('post', `/companies/${randomUUID()}/reject`, { reason: 'Documents missing' }, 404);
  });
});

describe('documents', () => {
  it('accepts only a file of the same user', async () => {
    const c = await w.company('carrier', 'pending');
    const path = `/companies/${c.company.id}/documents`;
    const fileId = await w.upload(c.token, Buffer.from('%PDF-1.4 a test document'), 'cr.pdf');
    const { body } = await c.api('post', path, { kind: 'commercial_registration', fileId, expiresOn: '2030-01-31' }, 201);
    expect(body).toMatchObject({ fileId, expiresOn: '2030-01-31' });
    await c.api('post', path, { kind: 'other', fileId }, 201);
    expect((await c.api('get', `/companies/${c.company.id}`)).body.documents).toHaveLength(2);
    await c.api('post', path, { kind: 'passport', fileId }, 400);
    await c.api('post', path, { kind: 'other', fileId, expiresOn: 'soon' }, 400);
    await c.api('post', path, { kind: 'other', fileId: await w.upload(carrier.token) }, 404);
    await other.api('post', path, { kind: 'other', fileId }, 404);
    await staff.api('post', path, { kind: 'other', fileId }, 404); // not their own file
    await staff.api('post', path, { kind: 'other', fileId: await w.upload(staff.token) }, 201);
    await w.guest('post', path, { kind: 'other', fileId }, 401);
  });
});

describe('members', () => {
  it('adds and lists people without the password hash', async () => {
    const path = `/companies/${shipper.company.id}/members`;
    const a = (await shipper.api('post', path, member(1), 201)).body;
    const b = (await shipper.api('post', path, member(2, { role: 'admin', locale: 'ar' }), 201)).body;
    expect([a.role, b.role, a.locale, b.locale]).toEqual(['shipper_member', 'shipper_admin', 'en', 'ar']);
    expect(a.phone).toBe('+966501110001');
    const c = (await carrier.api('post', `/companies/${carrier.company.id}/members`, member(3), 201)).body;
    expect(c.role).toBe('carrier_member');
    await w.driver(carrier.company.id);
    const list = (await carrier.api('get', `/companies/${carrier.company.id}/members`)).body.items as { role: string }[];
    expect(list.map((u) => u.role)).not.toContain('driver');
    expect(JSON.stringify([a, list])).not.toContain('password');
    expect((await shipper.api('post', path, member(1), 409)).body.code).toBe('already_exists');
    await shipper.api('post', path, member(4, { password: 'short' }), 400);
    await shipper.api('post', path, member(4, { role: 'driver' }), 400);
    await other.api('get', path, undefined, 404);
    await other.api('post', path, member(5), 404);
    await staff.api('get', path);
    await w.guest('get', path, undefined, 401);
    const plain = await w.signIn({ phone: a.phone });
    await plain.api('get', path, undefined, 403);
    await plain.api('post', path, member(6), 403);
  });

  it('blocks a person at once, changes the role, and never changes yourself', async () => {
    const path = `/companies/${other.company.id}/members`;
    const a = (await other.api('post', path, member(10), 201)).body;
    const session = await w.signIn({ phone: a.phone });
    await session.api('get', `/companies/${other.company.id}`);
    expect((await other.api('patch', `${path}/${a.id}`, { isActive: false })).body.isActive).toBe(false);
    await session.api('get', `/companies/${other.company.id}`, undefined, 401);
    await other.api('patch', `${path}/${a.id}`, { isActive: true });
    await session.api('get', `/companies/${other.company.id}`, undefined, 401);
    expect((await other.api('patch', `${path}/${a.id}`, { role: 'admin' })).body.role).toBe('shipper_admin');
    expect((await other.api('patch', `${path}/${a.id}`, {})).body.role).toBe('shipper_admin');
    expect((await other.api('patch', `${path}/${other.user.id}`, { isActive: false }, 403)).body.code).toBe('forbidden');
    await shipper.api('patch', `${path}/${a.id}`, { isActive: false }, 404);
    await shipper.api('patch', `/companies/${shipper.company.id}/members/${a.id}`, { isActive: false }, 404);
    await w.guest('patch', `${path}/${a.id}`, { isActive: false }, 401);
    const man = await w.driver(carrier.company.id);
    await carrier.api('patch', `/companies/${carrier.company.id}/members/${man.user.id}`, { role: 'admin' }, 404);
  });
});

describe('carriers', () => {
  it('keeps the approved carriers of each shipper', async () => {
    const path = `/approved-carriers/${carrier.company.id}`;
    await shipper.api('put', path);
    await shipper.api('put', path);
    expect((await shipper.api('get', '/approved-carriers')).body.items.map((c: { id: string }) => c.id)).toEqual([carrier.company.id]);
    expect((await other.api('get', '/approved-carriers')).body.items).toEqual([]);
    await other.api('delete', path, undefined, 404);
    await shipper.api('delete', path);
    await shipper.api('delete', path, undefined, 404);
    const waiting = await w.company('carrier', 'pending');
    for (const id of [waiting.company.id, other.company.id, randomUUID()]) await shipper.api('put', `/approved-carriers/${id}`, undefined, 404);
    await carrier.api('put', path, undefined, 403);
    await staff.api('get', '/approved-carriers', undefined, 400); // staff must say for which shipper
    await w.guest('delete', path, undefined, 401);
  });

  it('offers only approved carriers, with search and pages', async () => {
    const second = await w.company('carrier'), third = await w.company('carrier');
    await w.company('carrier', 'rejected');
    const approved = (await w.db.q.select().from(t.companies).where(and(eq(t.companies.kind, 'carrier'), eq(t.companies.status, 'approved')))).map((c) => c.id);
    const ids = await all(shipper.api, '/carriers');
    expect(ids).toHaveLength(approved.length);
    expect(new Set(ids)).toEqual(new Set(approved));
    expect(await all(staff.api, `/carriers?search=${encodeURIComponent(third.company.nameEn)}`)).toEqual([third.company.id]);
    expect(await all(shipper.api, '/carriers?search=%25')).toEqual([]);
    const { body } = await shipper.api('get', `/carriers?search=${encodeURIComponent(second.company.nameAr)}`);
    expect(Object.keys(body.items[0]).sort()).toEqual(['cityId', 'id', 'nameAr', 'nameEn']);
    await carrier.api('get', '/carriers', undefined, 403);
    await w.guest('get', '/carriers', undefined, 401);
  });
});

it('a company removes its own document, and nobody else can', async () => {
  const a = await w.company('carrier', 'pending'), b = await w.company('carrier'), path = `/companies/${a.company.id}/documents`;
  const doc = (await a.api('post', path, { kind: 'other', fileId: await w.upload(a.token) }, 201)).body;
  await b.api('delete', `${path}/${doc.id}`, undefined, 404); await a.api('delete', `${path}/${doc.id}`); await a.api('delete', `${path}/${doc.id}`, undefined, 404);
});
it('the registration number can be corrected until the approval', async () => {
  const a = await w.company('carrier', 'pending'), path = `/companies/${a.company.id}`, crNumber = `20${String(Date.now()).slice(-8)}`;
  await staff.api('post', `${path}/reject`, { reason: 'Registration number does not match' }, 200);
  expect((await a.api('patch', path, { crNumber })).body).toMatchObject({ crNumber, status: 'pending' });
  await staff.api('post', `${path}/approve`, {}, 200);
  await a.api('patch', path, { crNumber }); await a.api('patch', path, { crNumber: '1010999888' }, 400);
});
