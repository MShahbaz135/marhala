import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApp, World } from './helpers';

let w: World;
beforeAll(async () => { w = await startApp(); });
afterAll(() => w.stop());

describe('carrier groups', () => {
  it('creates, renames, replaces the list and deletes', async () => {
    const shipper = await w.company('shipper'), a = await w.company('carrier'), b = await w.company('carrier');
    const { body } = await shipper.api('post', '/carrier-groups', { name: 'النقل المبرد', carrierIds: [a.company.id, a.company.id] }, 201);
    expect(body).toMatchObject({ name: 'النقل المبرد', carriers: [{ id: a.company.id, nameAr: a.company.nameAr }] });
    expect(body.carriers).toHaveLength(1);
    const path = `/carrier-groups/${body.id}`;
    expect((await shipper.api('patch', path, { name: 'West coast' })).body).toMatchObject({ name: 'West coast', carriers: [{ id: a.company.id }] });
    expect((await shipper.api('patch', path, { carrierIds: [b.company.id] })).body.carriers.map((c: { id: string }) => c.id)).toEqual([b.company.id]);
    expect((await shipper.api('patch', path, { carrierIds: [] })).body.carriers).toEqual([]);
    expect((await shipper.api('get', '/carrier-groups')).body.items).toHaveLength(1);
    await shipper.api('delete', path);
    expect((await shipper.api('get', '/carrier-groups')).body.items).toEqual([]);
  });

  it('takes approved carriers only, and names are unique per shipper', async () => {
    const shipper = await w.company('shipper'), other = await w.company('shipper');
    const waiting = await w.company('carrier', 'pending');
    for (const bad of [waiting.company.id, other.company.id, randomUUID()]) await shipper.api('post', '/carrier-groups', { name: 'Bad', carrierIds: [bad] }, 404);
    expect((await shipper.api('get', '/carrier-groups')).body.items).toEqual([]); // nothing half saved
    await shipper.api('post', '/carrier-groups', { name: 'Cold', carrierIds: [] }, 201);
    expect((await shipper.api('post', '/carrier-groups', { name: 'cold' }, 409)).body.code).toBe('already_exists');
    await other.api('post', '/carrier-groups', { name: 'Cold' }, 201);
  });

  it('keeps shippers apart and refuses other roles', async () => {
    const shipper = await w.company('shipper'), other = await w.company('shipper'), carrier = await w.company('carrier');
    const { body } = await shipper.api('post', '/carrier-groups', { name: 'Mine' }, 201);
    await other.api('patch', `/carrier-groups/${body.id}`, { name: 'Theirs' }, 404);
    await other.api('delete', `/carrier-groups/${body.id}`, undefined, 404);
    expect((await other.api('get', '/carrier-groups')).body.items).toEqual([]);
    await carrier.api('get', '/carrier-groups', undefined, 403);
    await carrier.api('post', '/carrier-groups', { name: 'No' }, 403);
  });
});
