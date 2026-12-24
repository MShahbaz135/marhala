import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as t from '../src/db/schema';
import { PASSWORD, startApp, World } from './helpers';

let w: World;
beforeAll(async () => { w = await startApp(); });
afterAll(() => w.stop());

describe('my profile', () => {
  it('changes name, email and language for every role, also while pending', async () => {
    const shipper = await w.company('shipper', 'pending'), other = await w.company('shipper');
    const { body } = await shipper.api('patch', '/profile', { fullName: 'محمد العتيبي', email: 'NEW@Example.com', locale: 'ar' });
    expect(body).toMatchObject({ fullName: 'محمد العتيبي', email: 'new@example.com', locale: 'ar' });
    expect((await shipper.api('patch', '/profile', {})).body).toEqual(body);
    await other.api('patch', '/profile', { email: 'new@example.com' }, 409);
    await other.api('patch', '/profile', { locale: 'fr' }, 400);
    const man = await w.driver(other.company.id);
    await man.api('patch', '/profile', { fullName: 'سالم' });
    expect((await w.db.q.select().from(t.drivers).where(eq(t.drivers.id, man.driver.id)))[0]!.fullName).toBe('سالم');
    await w.guest('patch', '/profile', {}, 401);
  });

  it('changes the password and closes the other sessions only', async () => {
    const shipper = await w.company('shipper');
    const second = await w.signIn(shipper.user);
    const next = 'a brand new password';
    expect((await shipper.api('post', '/profile/password', { current: 'wrong password', next }, 400)).body.details[0].field).toBe('current');
    await shipper.api('post', '/profile/password', { current: PASSWORD, next: 'short' }, 400);
    await shipper.api('post', '/profile/password', { current: PASSWORD, next }, 200);
    await second.api('get', '/auth/me', undefined, 401);
    await shipper.api('get', '/auth/me');
    expect((await w.http.post('/v1/auth/login').send({ login: shipper.user.phone, password: next })).status).toBe(200);
    for (let i = 0; i < 10; i++) await shipper.api('post', '/profile/password', { current: 'wrong password', next }, 400);
    await shipper.api('post', '/profile/password', { current: next, next }, 429);
  });

  it('is closed to staff who use Login As', async () => {
    const admin = await w.staff(), shipper = await w.company('shipper');
    const res = await admin.api('post', `/auth/login-as/${shipper.user.id}`, { reason: 'Help with a booking' }, 200);
    const as = (path: string, method: 'post' | 'patch', body: object) => w.http[method](`/v1${path}`).set('Authorization', `Bearer ${res.body.accessToken}`).send(body);
    expect((await as('/profile', 'patch', { email: 'taken@example.com' })).status).toBe(403);
    expect((await as('/profile/password', 'post', { current: PASSWORD, next: 'a brand new password' })).status).toBe(403);
  });
});
