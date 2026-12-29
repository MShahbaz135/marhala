import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/settings/settings';
import * as t from '../src/db/schema';
import { startApp, World } from './helpers';

let w: World;
beforeAll(async () => { w = await startApp(); });
afterAll(() => w.stop());

describe('settings', () => {
  it('saves a subset, checks it with the saved values and logs what changed', async () => {
    const admin = await w.staff();
    expect((await admin.api('get', '/settings')).body).toEqual(DEFAULTS);
    expect((await admin.api('patch', '/settings', { innerRadiusM: 500, supportPhone: '920 000 000' })).body).toEqual({ ...DEFAULTS, innerRadiusM: 500, supportPhone: '920 000 000' });
    await admin.api('patch', '/settings', { outerRadiusM: 500 }, 400);
    await admin.api('patch', '/settings', { innerRadiusM: 2000 }, 400);
    await admin.api('patch', '/settings', { maxAttempts: 9 }, 400);
    await admin.api('patch', '/settings', { supportEmail: 'no' }, 400);
    await admin.api('patch', '/settings', {});
    await admin.api('patch', '/settings', { innerRadiusM: 500 }); // nothing changes
    expect((await admin.api('get', '/settings')).body.outerRadiusM).toBe(2000);
    const log = await w.db.q.select().from(t.activityLog);
    expect(log).toMatchObject([{ actorId: admin.user.id, action: 'settings_changed', data: { innerRadiusM: { from: 1000, to: 500 }, supportPhone: { from: '', to: '920 000 000' } } }]);
    await admin.api('patch', '/settings', { supportPhone: '920000000' });
    expect((await admin.api('get', '/settings')).body.supportPhone).toBe('920000000'); // stays text, and is not read back as a number
  });

  it('needs the permission, and everyone may read the support contacts', async () => {
    const admin = await w.staff(), agent = await w.staff('staff_agent');
    await admin.api('patch', '/settings', { supportEmail: 'help@example.com' });
    await w.db.q.update(t.users).set({ permissions: ['settings:read'] });
    await agent.api('get', '/settings');
    await agent.api('patch', '/settings', { maxAttempts: 3 }, 403);
    const shipper = await w.company('shipper', 'pending'), carrier = await w.company('carrier'), man = await w.driver(carrier.company.id);
    for (const who of [shipper, carrier, man, agent]) expect((await who.api('get', '/support')).body).toMatchObject({ supportEmail: 'help@example.com' });
    for (const who of [shipper, carrier, man]) await who.api('get', '/settings', undefined, 403);
    await w.guest('get', '/support', undefined, 401);
  });
});
