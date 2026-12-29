import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as t from '../src/db/schema';
import { PASSWORD, startApp, World } from './helpers';

let w: World;
beforeAll(async () => { w = await startApp(); });
afterAll(() => w.stop());

const person = (n: number, over: object = {}) => ({ fullName: 'موظف الدعم', phone: `05999000${String(n).padStart(2, '0')}`, email: `staff${n}@example.com`, password: PASSWORD, role: 'staff_agent', ...over });
const lastLog = async () => (await w.db.q.select().from(t.activityLog).orderBy(desc(t.activityLog.id)).limit(1))[0]!;

describe('staff users', () => {
  it('adds, changes and blocks staff, and logs what changed', async () => {
    const admin = await w.staff();
    const { body } = await admin.api('post', '/admin/staff', person(1, { permissions: ['pricing:write', 'pricing:write'] }), 201);
    expect(body).toMatchObject({ fullName: 'موظف الدعم', phone: '+966599900001', role: 'staff_agent', permissions: ['pricing:read', 'pricing:write'], isActive: true });
    await admin.api('post', '/admin/staff', person(1), 409);
    await admin.api('post', '/admin/staff', person(2, { password: 'short' }), 400);
    await admin.api('post', '/admin/staff', person(2, { role: 'shipper_admin' }), 400);
    await admin.api('post', '/admin/staff', person(2, { permissions: ['pricing:delete'] }), 400);
    expect((await admin.api('get', '/admin/staff')).body.items.map((u: { id: string }) => u.id).sort()).toEqual([admin.user.id, body.id].sort());

    const agent = await w.signIn({ phone: body.phone });
    const path = `/admin/staff/${body.id}`;
    expect((await admin.api('patch', path, { permissions: ['users:read'] })).body.permissions).toEqual(['users:read']);
    expect(await lastLog()).toMatchObject({ actorId: admin.user.id, action: 'staff_changed', entityId: body.id, data: { permissions: { from: ['pricing:read', 'pricing:write'], to: ['users:read'] } } });
    expect((await admin.api('patch', path, { role: 'staff_admin' })).body.permissions).toContain('settings:write');
    expect((await admin.api('patch', path, { role: 'staff_agent' })).body.permissions).toEqual([]);
    await admin.api('patch', path, { isActive: false });
    await agent.api('get', '/auth/me', undefined, 401);
    await admin.api('patch', path, { isActive: true });
    await agent.api('get', '/auth/me', undefined, 401); // the old session stays closed
    await admin.api('patch', `/admin/staff/${admin.user.id}`, { isActive: false }, 403);
    await admin.api('patch', `/admin/staff/${randomUUID()}`, { isActive: false }, 404);
    const shipper = await w.company('shipper');
    await admin.api('patch', `/admin/staff/${shipper.user.id}`, { role: 'staff_admin' }, 404);
    await shipper.api('get', '/admin/staff', undefined, 403);
  });

  it('keeps one active admin even when two remove each other at once', async () => {
    await w.db.q.update(t.users).set({ isActive: false }).where(eq(t.users.role, 'staff_admin'));
    const a = await w.staff(), b = await w.staff();
    const statuses = (await Promise.all([
      a.api('patch', `/admin/staff/${b.user.id}`, { role: 'staff_agent' }, undefined),
      b.api('patch', `/admin/staff/${a.user.id}`, { isActive: false }, undefined),
    ].map((p) => Promise.resolve(p)))).map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    const left = await w.db.q.select().from(t.users).where(eq(t.users.role, 'staff_admin'));
    expect(left.filter((u) => u.isActive)).toHaveLength(1);
  });

  it('blocks customer users with the permission only, never staff', async () => {
    const admin = await w.staff(), agent = await w.staff('staff_agent'), carrier = await w.company('carrier'), man = await w.driver(carrier.company.id);
    for (const who of [carrier, man]) {
      expect((await agent.api('patch', `/admin/users/${who.user.id}`, { isActive: false })).body).toEqual({ id: who.user.id, isActive: false });
      await who.api('get', '/auth/me', undefined, 401);
      expect(await lastLog()).toMatchObject({ action: 'user_blocked', entityId: who.user.id, data: { isActive: { from: true, to: false } } });
      await agent.api('patch', `/admin/users/${who.user.id}`, { isActive: true });
      await who.api('get', '/auth/me', undefined, 401);
    }
    await agent.api('patch', `/admin/users/${admin.user.id}`, { isActive: false }, 403);
    await agent.api('patch', `/admin/users/${randomUUID()}`, { isActive: false }, 404);
    await agent.api('get', '/admin/staff', undefined, 403);
    await agent.api('post', '/admin/staff', person(9), 403);
    await w.db.q.update(t.users).set({ permissions: [] }).where(eq(t.users.id, agent.user.id));
    await agent.api('patch', `/admin/users/${agent.user.id}`, { isActive: false }, 403);
  });
});
