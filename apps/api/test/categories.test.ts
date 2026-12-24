import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApp, World } from './helpers';

let w: World;
let shipper: Awaited<ReturnType<World['company']>>;
let other: Awaited<ReturnType<World['company']>>;
beforeAll(async () => { w = await startApp(); shipper = await w.company('shipper'); other = await w.company('shipper'); });
afterAll(() => w.stop());

const item = (sku: string, over: object = {}) => ({ sku, nameEn: 'Water pump', nameAr: 'مضخة مياه', ...over });
const BASE = 'sku,nameEn,nameAr,barcode,unitPriceSar,weightKg';
const send = (csv: string, expected = 200) => shipper.api('post', '/products/import', { csv }, expected);
const bySku = async (sku: string) => (await shipper.api('get', `/products?search=${sku}`)).body.items[0];
const categories = async () => (await shipper.api('get', '/product-categories')).body.items as { id: string; nameEn: string; nameAr: string }[];

describe('product categories and units', () => {
  it('manages categories and uses them on products', async () => {
    const { body: cat } = await shipper.api('post', '/product-categories', { nameEn: 'Pumps', nameAr: 'مضخات' }, 201);
    await shipper.api('post', '/product-categories', { nameEn: 'pumps', nameAr: 'مضخات' }, 409);
    expect((await shipper.api('patch', `/product-categories/${cat.id}`, { nameAr: 'المضخات' })).body).toEqual({ id: cat.id, nameEn: 'Pumps', nameAr: 'المضخات' });
    const p = (await shipper.api('post', '/products', item('C-1', { categoryId: cat.id, unit: 'pallet' }), 201)).body;
    expect(p).toMatchObject({ categoryId: cat.id, unit: 'pallet' });
    const plain = (await shipper.api('post', '/products', item('C-2'), 201)).body;
    expect(plain).toMatchObject({ categoryId: null, unit: 'piece' });
    await shipper.api('post', '/products', item('C-3', { unit: 'litre' }), 400);
    expect((await shipper.api('get', `/products?categoryId=${cat.id}`)).body.items.map((i: { sku: string }) => i.sku)).toEqual(['C-1']);
    await shipper.api('delete', `/product-categories/${cat.id}`);
    expect((await shipper.api('get', `/products/${p.id}`)).body).toMatchObject({ categoryId: null, unit: 'pallet' });
  });

  it('keeps companies apart and refuses other roles', async () => {
    const { body: cat } = await other.api('post', '/product-categories', { nameEn: 'Theirs', nameAr: 'لهم' }, 201);
    await shipper.api('patch', `/product-categories/${cat.id}`, { nameEn: 'Mine' }, 404);
    await shipper.api('patch', `/product-categories/${cat.id}`, {}, 404);
    await shipper.api('delete', `/product-categories/${cat.id}`, undefined, 404);
    await shipper.api('post', '/products', item('X-1', { categoryId: cat.id }), 404);
    const mine = (await shipper.api('post', '/products', item('X-2'), 201)).body;
    await shipper.api('patch', `/products/${mine.id}`, { categoryId: cat.id }, 404);
    const carrier = await w.company('carrier');
    await carrier.api('get', '/product-categories', undefined, 403);
    await carrier.api('post', '/product-categories', { nameEn: 'No', nameAr: 'لا' }, 403);
  });

  it('imports the two extra columns and still reads the old file', async () => {
    await send(`${BASE},unit,category\nI-1,Pump,مضخة,,1,,Box,Spare parts\nI-2,Hose,خرطوم,,1,,,spare PARTS\nI-3,Seal,حشية,,1,,drum,`);
    const spare = (await categories()).filter((c) => c.nameEn.toLowerCase() === 'spare parts');
    expect(spare).toHaveLength(1);
    expect(await bySku('I-1')).toMatchObject({ unit: 'box', categoryId: spare[0]!.id });
    expect(await bySku('I-2')).toMatchObject({ unit: 'piece', categoryId: spare[0]!.id });
    expect(await bySku('I-3')).toMatchObject({ unit: 'drum', categoryId: null });
    // The old file changes names and leaves unit and category alone.
    expect((await send(`${BASE}\nI-1,Pump two,مضخة,,2,`)).body).toEqual({ created: 0, updated: 1 });
    expect(await bySku('I-1')).toMatchObject({ nameEn: 'Pump two', unit: 'box', categoryId: spare[0]!.id });
    await send(`${BASE},category\nI-3,Seal,حشية,,1,,أختام`);
    expect(await bySku('I-3')).toMatchObject({ unit: 'drum', categoryId: (await categories()).find((c) => c.nameEn === 'أختام')!.id });
    await send(`${BASE},unit\nI-4,Seal,حشية,,1,,roll`);
    expect(await bySku('I-4')).toMatchObject({ unit: 'roll', categoryId: null });
  });

  it('saves no category and no product when a row is wrong', async () => {
    const { body } = await send(`${BASE},unit,category\nB-1,Pump,مضخة,,1,,litre,Never made`, 400);
    expect(body.details).toMatchObject([{ row: 2, field: 'unit' }]);
    await send(`${BASE},colour\nB-2,Pump,مضخة,,1,,red`, 400);
    expect((await categories()).map((c) => c.nameEn)).not.toContain('Never made');
    expect(await bySku('B-1')).toBeUndefined();
  });
});
