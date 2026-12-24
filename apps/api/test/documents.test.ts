import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { PLACE, reset, startApp, World } from './helpers';

let w: World;
let m: Awaited<ReturnType<World['market']>>;
beforeAll(async () => { w = await startApp(); });
beforeEach(async () => { await reset(w.db); m = await w.market(); });
afterAll(() => w.stop());

async function pdf(who: { token: string }, path: string, status = 200) {
  const res = await w.http.get(`/v1${path}`).set('Authorization', `Bearer ${who.token}`).buffer(true).parse((r, done) => { const p: Buffer[] = []; r.on('data', (x: Buffer) => p.push(x)); r.on('end', () => done(null, Buffer.concat(p))); });
  expect(res.status, path).toBe(status);
  if (status === 200) { expect(res.headers['content-type']).toBe('application/pdf'); expect(res.body.subarray(0, 5).toString()).toBe('%PDF-'); }
  if (process.env.SAVE_PDF && status === 200) { mkdirSync(process.env.SAVE_PDF, { recursive: true }); writeFileSync(`${process.env.SAVE_PDF}/${path.split('/').pop()}${who === m.carrier ? '-carrier' : ''}.pdf`, res.body); }
  return res.body as Buffer;
}
const pages = (b: Buffer) => b.toString('latin1').match(/\/Type \/Page\b(?!s)/g)?.length;

it('makes every paper of a finished trip, and only for the people of that trip', async () => {
  const { orderId, order } = await m.trip('in_transit');
  await w.scan(m.man, orderId, order.packages.map((p: { code: string }) => ({ code: p.code, stage: 'delivery', ...PLACE.jeddah })));
  await m.man.api('post', `/driver/stops/${order.stops[1].id}/complete`, { photoIds: [await w.upload(m.man.token)], signatureId: await w.upload(m.man.token), receivedBy: 'هدى عمر', ...PLACE.jeddah, completedAt: new Date().toISOString() }, 200);

  expect(pages(await pdf(m.shipper, `/orders/${orderId}/labels.pdf`))).toBe(3); // one per package
  await pdf(m.carrier, `/orders/${orderId}/labels.pdf`, 403);
  for (const who of [m.shipper, m.carrier, m.man]) await pdf(who, `/orders/${orderId}/transport.pdf`);
  for (const who of [m.shipper, m.carrier]) await pdf(who, `/orders/${orderId}/report.pdf`);

  const mine = (await m.shipper.api('get', '/invoices')).body.items, theirs = (await m.carrier.api('get', '/invoices')).body.items;
  expect(mine).toHaveLength(1);
  expect(mine[0]).toMatchObject({ number: 'INV-000001', kind: 'delivery', price: { totalHalalas: 303_600, marginHalalas: null, carrierHalalas: null } });
  expect(theirs[0].price).toMatchObject({ carrierHalalas: 240_000, totalHalalas: null, freightHalalas: null });
  for (const who of [m.shipper, m.carrier]) await pdf(who, `/invoices/${mine[0].id}/pdf`);

  const stranger = await w.company('shipper');
  for (const path of ['labels.pdf', 'transport.pdf', 'report.pdf']) await pdf(stranger, `/orders/${orderId}/${path}`, 404);
  await pdf(stranger, `/invoices/${mine[0].id}/pdf`, 404);
  await pdf(m.shipper, `/invoices/${randomUUID()}/pdf`, 404);
  expect((await stranger.api('get', '/invoices')).body.items).toEqual([]);
});
