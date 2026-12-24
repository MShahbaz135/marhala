import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { notify } from '../src/notifications/notify';
import { startApp, World } from './helpers';

let w: World;
beforeAll(async () => { w = await startApp(); });
afterAll(() => w.stop());

type Who = { api: Awaited<ReturnType<World['staff']>>['api'] };
const list = async (who: Who, query = '') => (await who.api('get', `/notifications${query}`)).body;
const unread = async (who: Who) => (await who.api('get', '/notifications/count')).body.unread;

describe('notifications', () => {
  it('tells staff that a company waits and the company what was decided', async () => {
    const staff = await w.staff(), agent = await w.staff('staff_agent');
    const carrier = await w.company('carrier', 'pending');
    const man = await w.driver(carrier.company.id);
    await staff.api('post', `/companies/${carrier.company.id}/reject`, { reason: 'السجل التجاري غير واضح' }, 200);
    expect((await list(carrier)).items).toMatchObject([{ type: 'company_rejected', entity: 'company', entityId: carrier.company.id, data: { reason: 'السجل التجاري غير واضح' }, readAt: null }]);
    expect(await unread(staff)).toBe(0);
    await carrier.api('patch', `/companies/${carrier.company.id}`, { nameAr: 'شركة النقل' });
    for (const who of [staff, agent]) expect((await list(who)).items).toMatchObject([{ type: 'company_waiting', data: { nameAr: 'شركة النقل' } }]);
    await carrier.api('patch', `/companies/${carrier.company.id}`, { nameAr: 'شركة النقل السريع' }); // already waiting
    expect(await unread(staff)).toBe(1);
    await staff.api('post', `/companies/${carrier.company.id}/approve`, undefined, 200);
    expect((await list(carrier)).items.map((n: { type: string }) => n.type)).toEqual(['company_approved', 'company_rejected']);
    expect(await unread(man)).toBe(0);
  });

  it('pages, filters and marks only your own as read', async () => {
    const a = await w.company('shipper', 'pending'), b = await w.company('shipper');
    for (let i = 0; i < 3; i++) await notify(w.db.q, { userId: a.user.id }, { type: 'booking_priced', data: { i } });
    await notify(w.db.q, { userId: b.user.id }, { type: 'booking_priced' });
    const first = await list(a, '?limit=2');
    expect(first.items.map((n: { data: { i: number } }) => n.data.i)).toEqual([2, 1]);
    expect((await list(a, `?limit=2&cursor=${first.nextCursor}`)).items.map((n: { data: { i: number } }) => n.data.i)).toEqual([0]);
    const theirs = (await list(b)).items[0].id;
    await a.api('post', '/notifications/read', { ids: [first.items[0].id, theirs] }, 200);
    expect([await unread(a), await unread(b)]).toEqual([2, 1]);
    expect((await list(a, '?unread=true')).items).toHaveLength(2);
    await a.api('post', '/notifications/read', { ids: [] }, 200);
    expect(await unread(a)).toBe(2);
    await a.api('post', '/notifications/read', {}, 200);
    expect([await unread(a), await unread(b)]).toEqual([0, 1]);
    await w.guest('get', '/notifications', undefined, 401);
  });
});
