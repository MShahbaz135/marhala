import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApp, World } from './helpers';

let w: World;
let shipper: Awaited<ReturnType<World['company']>>;
let other: Awaited<ReturnType<World['company']>>;
let carrier: Awaited<ReturnType<World['company']>>;
beforeAll(async () => {
  w = await startApp();
  shipper = await w.company('shipper');
  other = await w.company('shipper');
  carrier = await w.company('carrier');
});
afterAll(() => w.stop());

type Api = Awaited<ReturnType<World['staff']>>['api'];
async function all(api: Api, path: string) {
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const { body }: { body: { items: { id: string }[]; nextCursor: string | null } } = await api('get', `${path}${path.includes('?') ? '&' : '?'}limit=2${cursor ? `&cursor=${cursor}` : ''}`);
    ids.push(...body.items.map((i) => i.id));
    cursor = body.nextCursor;
  } while (cursor);
  return ids;
}
const item = (sku: string, over: object = {}) => ({ sku, nameEn: 'Water pump', nameAr: 'مضخة مياه', ...over });
const HEADER = 'sku,nameEn,nameAr,barcode,unitPriceSar,weightKg';
const csv = (...rows: string[]) => [HEADER, ...rows].join('\r\n');
const listed = async (api: Api, search: string) => (await api('get', `/products?search=${encodeURIComponent(search)}`)).body.items;

describe('products', () => {
  it('saves with a tidy SKU that is unique inside one company only', async () => {
    const { body } = await shipper.api('post', '/products', item('  pump-1 ', { barcode: '628', unitPriceHalalas: 1255, weightGrams: 900 }), 201);
    expect(body).toMatchObject({ sku: 'PUMP-1', unitPriceHalalas: 1255, weightGrams: 900, isActive: true });
    expect((await shipper.api('post', '/products', item('PUMP-1'), 409)).body.code).toBe('already_exists');
    await other.api('post', '/products', item('PUMP-1'), 201);
    const second = (await shipper.api('post', '/products', item('pump-2'), 201)).body;
    expect(second).toMatchObject({ unitPriceHalalas: 0, barcode: null, weightGrams: null });
    await shipper.api('patch', `/products/${second.id}`, { sku: 'pump-1' }, 409);
    for (const bad of [{ unitPriceHalalas: 1.5 }, { unitPriceHalalas: -1 }, { weightGrams: 0 }, { nameAr: '' }]) await shipper.api('post', '/products', item('BAD', bad), 400);
    await shipper.api('post', '/products', item('   '), 400);
  });

  it('changes, archives and restores', async () => {
    const p = (await shipper.api('post', '/products', item('ARCH-1', { unitPriceHalalas: 500 }), 201)).body;
    const path = `/products/${p.id}`;
    expect((await shipper.api('patch', path, { isActive: false })).body).toMatchObject({ isActive: false, unitPriceHalalas: 500 });
    expect(await listed(shipper.api, 'ARCH-1')).toEqual([]);
    expect(await all(shipper.api, '/products?archived=true')).toEqual([p.id]);
    expect((await shipper.api('get', path)).body.isActive).toBe(false);
    expect((await shipper.api('patch', path, { isActive: true, nameEn: 'Big pump' })).body).toMatchObject({ isActive: true, nameEn: 'Big pump' });
    expect((await shipper.api('patch', path, {})).body.nameEn).toBe('Big pump');
  });

  it('keeps companies apart and refuses other roles', async () => {
    const p = (await shipper.api('post', '/products', item('MINE-1'), 201)).body;
    const path = `/products/${p.id}`;
    await other.api('get', path, undefined, 404);
    await other.api('patch', path, { isActive: false }, 404);
    await other.api('patch', path, {}, 404);
    expect(await listed(other.api, 'MINE-1')).toEqual([]);
    await shipper.api('get', `/products/${randomUUID()}`, undefined, 404);
    await carrier.api('get', '/products', undefined, 403);
    await carrier.api('post', '/products', item('X'), 403);
    await carrier.api('post', '/products/import', { csv: csv() }, 403);
    await w.guest('get', '/products', undefined, 401);
    await w.guest('post', '/products/import', { csv: csv() }, 401);
  });

  it('pages once each and searches literally', async () => {
    const mine = await w.company('shipper');
    const ids: string[] = [];
    for (const [sku, nameAr] of [['A1', 'مضخة'], ['A2', 'مضخة'], ['A3', `خرطوم "x_%" O'B`], ['A4', 'مضخة'], ['A5', 'مضخة']]) ids.push((await mine.api('post', '/products', item(sku!, { nameAr }), 201)).body.id);
    expect(await all(mine.api, '/products')).toEqual([...ids].reverse());
    for (const text of ['خرطوم', '%', '_', '"', "O'B"]) expect(await all(mine.api, `/products?search=${encodeURIComponent(text)}`), text).toEqual([ids[2]]);
  });
});

describe('import', () => {
  const send = (csvText: string, expected = 200) => shipper.api('post', '/products/import', { csv: csvText }, expected);

  it('reads quoted fields and exact money, then updates by SKU', async () => {
    const first = csv('imp-1,"Pump, ""heavy""\nduty",مضخة,628100,12.55,1.005', 'IMP-2,Hose,خرطوم,,0.29,', 'IMP-3,Valve,صمام,,19.9,2');
    expect((await send('\uFEFF' + first + '\r\n')).body).toEqual({ created: 3, updated: 0 });
    expect((await listed(shipper.api, 'IMP-1'))[0]).toMatchObject({ sku: 'IMP-1', nameEn: 'Pump, "heavy"\nduty', unitPriceHalalas: 1255, weightGrams: 1005, barcode: '628100' });
    expect((await listed(shipper.api, 'IMP-2'))[0]).toMatchObject({ unitPriceHalalas: 29, weightGrams: null, barcode: null });
    const valve = (await listed(shipper.api, 'IMP-3'))[0];
    expect(valve.unitPriceHalalas).toBe(1990);
    await shipper.api('patch', `/products/${valve.id}`, { isActive: false });
    expect((await send(csv('imp-3,Valve two,صمام,,20,', 'IMP-4,Seal,حشية,,1,'))).body).toEqual({ created: 1, updated: 1 });
    expect((await shipper.api('get', `/products/${valve.id}`)).body).toMatchObject({ nameEn: 'Valve two', unitPriceHalalas: 2000, weightGrams: null, isActive: false });
    expect((await other.api('post', '/products/import', { csv: csv('IMP-1,Pump,مضخة,,1,') })).body).toEqual({ created: 1, updated: 0 });
  });

  it('saves nothing when any row is wrong, and names every problem', async () => {
    const { body } = await send(csv('ALL-1,Pump,مضخة,,1,', 'ALL-2,P,مضخة,,1.234,0', 'all-1,Pump,مضخة,,abc,', ',Pump,مضخة,,1,', 'ALL-5,Pump,مضخة,,1'), 400);
    expect(body.code).toBe('validation');
    const found = body.details.map((d: { row: number; field: string }) => `${d.row}:${d.field}`);
    expect(found).toEqual(expect.arrayContaining(['3:nameEn', '3:unitPriceSar', '3:weightKg', '4:sku', '4:unitPriceSar', '5:sku', '6:csv']));
    expect(body.details.every((d: { problem: string }) => d.problem)).toBe(true);
    expect(await listed(shipper.api, 'ALL-1')).toEqual([]);
  });

  it('refuses a wrong header, a broken quote, too many rows and a missing body', async () => {
    expect((await send('sku,name\nA,B', 400)).body.details[0].field).toBe('header');
    await send('', 400);
    await send(csv('Q-1,"Pump,مضخة,,1,'), 400);
    const rows = (n: number) => Array.from({ length: n }, (_, i) => `R${i},ab,cd,,1,`);
    await send(csv(...rows(2001)), 400);
    expect((await send(csv(...rows(2000)))).body).toEqual({ created: 2000, updated: 0 });
    await shipper.api('post', '/products/import', {}, 400);
    expect((await send(csv())).body).toEqual({ created: 0, updated: 0 });
  });

  it('accepts almost 1 MB of CSV and refuses more with a clear answer', async () => {
    const long = 'ب'.repeat(110);
    const big = csv(...Array.from({ length: 2000 }, (_, i) => `BIG-${i},${'x'.repeat(110)},${long},,1,`));
    expect(Buffer.byteLength(big)).toBeGreaterThan(600_000);
    expect((await send(big)).body.created).toBe(2000);
    await send('x'.repeat(1_000_001), 400);
    expect((await send('x'.repeat(3_000_000), 413)).body.code).toBe('too_large');
  });
});
