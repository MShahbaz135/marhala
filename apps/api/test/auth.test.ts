import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { activityLog, loginCodes, sessions, users } from '../src/db/schema';
import { count, lastCode, PASSWORD, reset, startApp, World } from './helpers';

let w: World;
beforeAll(async () => { w = await startApp(); });
beforeEach(() => reset(w.db));
afterAll(() => w.stop());

const signUp = (over: { company?: object; user?: object } = {}) => ({
  company: { kind: 'shipper', nameEn: 'Desert Foods', nameAr: 'أغذية الصحراء', crNumber: '1010123456', ...over.company },
  user: { fullName: 'Sara Ali', phone: '0512345678', email: 'Sara@Example.com', password: PASSWORD, locale: 'ar', ...over.user },
});
const login = (body: object) => w.http.post('/v1/auth/login').send(body);
const verify = (body: object) => w.http.post('/v1/auth/verify-code').send(body);
const refresh = (refreshToken: string) => w.http.post('/v1/auth/refresh').send({ refreshToken });

describe('sign-up', () => {
  it('creates a company that waits for approval, and its admin', async () => {
    const res = await w.guest('post', '/auth/sign-up', signUp(), 201);
    expect(res.body.status).toBe('pending');
    const me = await w.signIn({ phone: '+966512345678' });
    const { body } = await me.api('get', '/auth/me');
    expect(body).toMatchObject({ role: 'shipper_admin', email: 'sara@example.com', locale: 'ar', company: { nameAr: 'أغذية الصحراء', status: 'pending' } });
    expect((await me.api('get', '/bookings', undefined, 403)).body.code).toBe('company_not_approved');
  });
  it('refuses the same phone, email or registration number twice and saves nothing', async () => {
    await w.guest('post', '/auth/sign-up', signUp(), 201);
    for (const other of [{ company: { crNumber: '1010999999' } }, { company: { crNumber: '1010999999' }, user: { phone: '0599999999' } }, { user: { phone: '0599999999', email: 'new@example.com' } }]) {
      expect((await w.guest('post', '/auth/sign-up', signUp(other), 409)).body.code).toBe('already_exists');
    }
    expect(await count(w.db, 'companies')).toBe(1);
  });
  it('explains each wrong field, in Arabic when asked', async () => {
    const res = await w.http.post('/v1/auth/sign-up').set('Accept-Language', 'ar-SA').send(signUp({ company: { crNumber: '12' }, user: { password: 'short' } }));
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/[\u0600-\u06ff]/);
    expect(res.body.details.map((d: { field: string }) => d.field)).toEqual(['company.crNumber', 'user.password']);
  });
  it('cannot make a staff account', async () => {
    await w.guest('post', '/auth/sign-up', { ...signUp(), user: { ...signUp().user, role: 'staff_admin' } }, 201);
    expect((await w.db.q.select().from(users))[0]!.role).toBe('shipper_admin');
  });
});

describe('sign-in', () => {
  it('works with phone or email, and never stores the password or code as text', async () => {
    const u = await w.user('staff_agent');
    expect((await login({ login: u.email!.toUpperCase(), password: PASSWORD })).status).toBe(200);
    expect((await login({ login: u.phone.replace('+966', '0'), password: PASSWORD })).status).toBe(200);
    const code = await lastCode(w.db, u.phone);
    const [row] = await w.db.q.select().from(loginCodes).where(eq(loginCodes.userId, u.id));
    expect(JSON.stringify(row)).not.toContain(code);
    expect(u.passwordHash).toContain('$argon2id$');
  });
  it('gives the same answer for a wrong password and an unknown user', async () => {
    const u = await w.user('staff_agent');
    const a = await login({ login: u.phone, password: 'wrong' }), b = await login({ login: '0500000001', password: 'wrong' });
    expect(a.status).toBe(401);
    expect(a.body).toEqual(b.body);
  });
  it('allows three tries for a code, and one use', async () => {
    const u = await w.user('staff_agent');
    const { challengeId } = (await login({ login: u.phone, password: PASSWORD })).body;
    const code = await lastCode(w.db, u.phone);
    const wrong = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 3; i++) expect((await verify({ challengeId, code: wrong })).status).toBe(401);
    expect((await verify({ challengeId, code })).status).toBe(401); // right, but too late
    const again = (await login({ login: u.phone, password: PASSWORD })).body.challengeId;
    const good = await lastCode(w.db, u.phone);
    expect((await verify({ challengeId: again, code: good })).status).toBe(200);
    expect((await verify({ challengeId: again, code: good })).status).toBe(401);
  });
  it('counts guesses that are sent at the same moment', async () => {
    const u = await w.user('staff_agent');
    const { challengeId } = (await login({ login: u.phone, password: PASSWORD })).body;
    const code = await lastCode(w.db, u.phone);
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    await Promise.all(Array.from({ length: 20 }, () => verify({ challengeId, code: wrong })));
    expect((await w.db.q.select().from(loginCodes))[0]!.triesLeft).toBe(0);
  });
  it('refuses an old code', async () => {
    const u = await w.user('staff_agent');
    const { challengeId } = (await login({ login: u.phone, password: PASSWORD })).body;
    await w.db.q.update(loginCodes).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await verify({ challengeId, code: await lastCode(w.db, u.phone) })).body.code).toBe('wrong_code');
  });
  it('stops password guessing after 10 tries', async () => {
    const u = await w.user('staff_agent');
    for (let i = 0; i < 10; i++) expect((await login({ login: u.phone, password: 'wrong' })).status).toBe(401);
    expect((await login({ login: u.phone, password: PASSWORD })).status).toBe(429);
    expect((await login({ login: (await w.user('staff_agent')).phone, password: PASSWORD })).status).toBe(200); // others are not blocked
  });
});

describe('sessions', () => {
  it('gives a new token each time, and closes the session when an old one is copied', async () => {
    const s = await w.staff();
    const second = (await refresh(s.refreshToken)).body;
    expect(second.refreshToken).not.toBe(s.refreshToken);
    expect((await refresh(s.refreshToken)).status).toBe(401); // a second browser tab, a moment later: refused, but nothing is closed
    await s.api('get', '/auth/me');
    await w.db.q.update(sessions).set({ rotatedAt: new Date(Date.now() - 11_000) });
    expect((await refresh(s.refreshToken)).status).toBe(401); // the old one again: a thief or the real user
    expect((await refresh(second.refreshToken)).status).toBe(401); // so both are closed
    await s.api('get', '/auth/me', undefined, 401);
  });
  it('lets only one of two refreshes at the same moment succeed', async () => {
    const s = await w.staff();
    const both = await Promise.all([refresh(s.refreshToken), refresh(s.refreshToken)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 401]);
  });
  it('gives a browser the refresh token only as a protected cookie', async () => {
    const u = await w.user('staff_agent');
    const { challengeId } = (await login({ login: u.phone, password: PASSWORD })).body;
    const res = await verify({ challengeId, code: await lastCode(w.db, u.phone), client: 'web' });
    expect(res.body.refreshToken).toBeNull();
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/HttpOnly/); expect(cookie).toMatch(/SameSite=Strict/);
    const next = await w.http.post('/v1/auth/refresh').set('Cookie', cookie.split(';')[0]!).send({});
    expect(next.status).toBe(200);
    expect(next.body.refreshToken).toBeNull();
  });
  it('stops at once after sign-out, and when the user is blocked', async () => {
    const a = await w.staff(), b = await w.staff();
    await a.api('post', '/auth/logout', undefined, 200);
    await a.api('get', '/auth/me', undefined, 401);
    await w.db.q.update(users).set({ isActive: false }).where(eq(users.id, b.user.id));
    await b.api('get', '/auth/me', undefined, 401);
  });
  it('refuses a changed, foreign or empty token', async () => {
    const { token } = await w.staff();
    const [h, p, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
    for (const bad of [`${h}.${p}.${sig!.slice(0, -4)}AAAA`, `${forged}.${p}.`, 'nonsense', '']) {
      expect((await w.http.get('/v1/auth/me').set('Authorization', `Bearer ${bad}`)).status).toBe(401);
    }
    expect((await refresh("x' or 1=1 --.abc")).status).toBe(401);
  });
});

describe('forgotten password', () => {
  it('changes the password with a code and signs out every device', async () => {
    const s = await w.staff();
    const { challengeId } = (await w.guest('post', '/auth/forgot-password', { login: s.user.phone }, 200)).body;
    const code = await lastCode(w.db, s.user.phone);
    await w.guest('post', '/auth/reset-password', { challengeId, code, password: 'a brand new password' }, 200);
    await s.api('get', '/auth/me', undefined, 401);
    expect((await login({ login: s.user.phone, password: PASSWORD })).status).toBe(401);
    expect((await login({ login: s.user.phone, password: 'a brand new password' })).status).toBe(200);
  });
  it('does not reveal who has an account', async () => {
    const res = await w.guest('post', '/auth/forgot-password', { login: '0500000009' }, 200);
    expect(res.body.challengeId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await count(w.db, 'outbox')).toBe(0);
  });
  it('does not accept a sign-in code as a reset code', async () => {
    const u = await w.user('staff_agent');
    const { challengeId } = (await login({ login: u.phone, password: PASSWORD })).body;
    await w.guest('post', '/auth/reset-password', { challengeId, code: await lastCode(w.db, u.phone), password: 'a brand new password' }, 401);
  });
});

describe('Login As', () => {
  it('needs the permission and a reason, is marked, is logged and lasts one hour', async () => {
    const admin = await w.staff(), agent = await w.staff('staff_agent'), shipper = await w.company('shipper');
    await w.db.q.update(users).set({ permissions: ['bookings:read'] }).where(eq(users.id, agent.user.id)); // an agent without the permission
    await agent.api('post', `/auth/login-as/${shipper.user.id}`, { reason: 'Helping by phone' }, 403);
    await admin.api('post', `/auth/login-as/${shipper.user.id}`, { reason: '' }, 400);
    const { accessToken } = (await admin.api('post', `/auth/login-as/${shipper.user.id}`, { reason: 'Helping by phone' }, 200)).body;
    const me = await w.http.get('/v1/auth/me').set('Authorization', `Bearer ${accessToken}`);
    expect(me.body).toMatchObject({ id: shipper.user.id, actingAsUser: true });
    const [log] = await w.db.q.select().from(activityLog);
    expect(log).toMatchObject({ actorId: admin.user.id, action: 'login_as', entityId: shipper.user.id, data: { reason: 'Helping by phone' } });
    const [s] = await w.db.q.select().from(sessions).where(eq(sessions.actorId, admin.user.id));
    expect(s!.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(3_601_000); // the clock of the database is more exact than the one of Node, so one second more is allowed
  });
  it('cannot open another staff account', async () => {
    const admin = await w.staff();
    await admin.api('post', `/auth/login-as/${(await w.user('staff_agent')).id}`, { reason: 'Just looking' }, 403);
  });
});
