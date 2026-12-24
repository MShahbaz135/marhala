import { Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { AppError } from '../common/errors';
import { westernDigits } from '../common/dto';
import { newest, olderThan, searchIn } from '../companies/companies';
import { Db, Tx } from '../db';
import { productCategories, products, productUnit } from '../db/schema';

type Product = typeof products.$inferSelect;
export type NewProduct = Pick<Product, 'sku' | 'nameEn' | 'nameAr' | 'unitPriceHalalas' | 'isActive'> & { barcode?: string | null; weightGrams?: number | null; categoryId?: string | null; unit?: Product['unit'] };
/** `unit` and `category` are undefined when the file has no such column, so an import of an old file does not reset them. */
type Imported = Pick<Product, 'sku' | 'nameEn' | 'nameAr' | 'unitPriceHalalas' | 'barcode' | 'weightGrams'> & { unit?: Product['unit']; category?: string | null };
export const MAX_ROWS = 2000;
const HEADER = ['sku', 'nameEn', 'nameAr', 'barcode', 'unitPriceSar', 'weightKg'];
const EXTRA = ['unit', 'category'];

/** RFC 4180: a quoted field may hold commas, new lines and doubled quotes. Returns null for a broken quote. */
export function parseCsv(text: string): string[][] | null {
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\n|\r|$)/y;
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  while (field.lastIndex < src.length) {
    const m = field.exec(src);
    if (!m) return null;
    row.push(m[1] !== undefined ? m[1].replaceAll('""', '"') : m[2]!);
    if (m[3] !== ',') { rows.push(row); row = []; } else if (field.lastIndex === src.length) rows.push([...row, '']);
  }
  return rows.filter((r) => r.length > 1 || r[0]!.trim() !== '');
}

/** "12.55" with 2 places is 1255. Digits are moved as text, so there is no floating point error. */
function scaled(text: string, places: number): number | null {
  const m = /^(\d{1,9})(?:\.(\d+))?$/.exec(westernDigits(text));
  if (!m || (m[2]?.length ?? 0) > places) return null;
  return Number(m[1] + (m[2] ?? '').padEnd(places, '0'));
}

/** Reads every row and collects every problem, so the shipper can fix the file in one go. */
export function readProducts(csv: string): Imported[] {
  const problems: { row: number; field: string; problem: string }[] = [];
  const fail = (row: number, field: string, problem: string) => problems.push({ row, field, problem });
  const stop = (row: number, field: string, problem: string) => new AppError('validation', [{ row, field, problem }]);
  const table = parseCsv(csv);
  if (!table) throw stop(0, 'csv', 'A quoted field is not closed or has text around it');
  const [header, ...rows] = table;
  const columns = header?.map((h) => h.trim()) ?? [];
  const extra = columns.slice(HEADER.length);
  // The extra columns may be left out, but keep their order.
  if (columns.slice(0, HEADER.length).join() !== HEADER.join() || !['', 'unit', 'category', EXTRA.join()].includes(extra.join()))
    throw stop(1, 'header', `The first line must be ${HEADER.join()}, optionally followed by ${EXTRA.join()}`);
  if (rows.length > MAX_ROWS) throw stop(MAX_ROWS + 2, 'csv', `At most ${MAX_ROWS} rows`);

  const seen = new Set<string>();
  const list = rows.map((cells, i) => {
    const row = i + 2; // as a spreadsheet numbers it: the header is row 1
    if (cells.length !== columns.length) fail(row, 'csv', `There must be ${columns.length} columns`);
    const [sku = '', nameEn = '', nameAr = '', barcode = '', price = '', weight = ''] = cells.map((c) => c.trim());
    const cell = (name: string) => extra.includes(name) ? (cells[columns.indexOf(name)] ?? '').trim() : undefined;
    const unitText = cell('unit'), category = cell('category');
    const unit = unitText === undefined ? undefined : productUnit.enumValues.find((u) => u === (unitText.toLowerCase() || 'piece'));
    if (unitText !== undefined && !unit) fail(row, 'unit', `Use one of ${productUnit.enumValues.join(', ')}`);
    if (category && (category.length < 2 || category.length > 120)) fail(row, 'category', 'Use 2 to 120 characters');
    const code = sku.toUpperCase();
    if (!code || code.length > 64) fail(row, 'sku', 'Use 1 to 64 characters');
    else if (seen.has(code)) fail(row, 'sku', 'This SKU is in the file twice');
    seen.add(code);
    for (const [field, value] of [['nameEn', nameEn], ['nameAr', nameAr]] as const) if (value.length < 2 || value.length > 120) fail(row, field, 'Use 2 to 120 characters');
    if (barcode.length > 64) fail(row, 'barcode', 'At most 64 characters');
    const unitPriceHalalas = scaled(price, 2);
    if (unitPriceHalalas === null) fail(row, 'unitPriceSar', 'Use a price such as 12.55');
    const weightGrams = weight ? scaled(weight, 3) : null;
    if (weight && (!weightGrams || weightGrams > 100_000_000)) fail(row, 'weightKg', 'Use a weight above 0 and up to 100000, such as 1.25');
    return { sku: code, nameEn, nameAr, barcode: barcode || null, unitPriceHalalas: unitPriceHalalas!, weightGrams, unit, category: category === '' ? null : category };
  });
  if (problems.length) throw new AppError('validation', problems);
  return list;
}

@Injectable()
export class ProductsService {
  constructor(private db: Db) {}

  list(companyId: string, q: { cursor?: string; limit: number; search?: string; archived: boolean; categoryId?: string }) {
    return this.db.q.select().from(products)
      .where(and(eq(products.companyId, companyId), eq(products.isActive, !q.archived), searchIn(q.search, products.sku, products.nameEn, products.nameAr, products.barcode), olderThan(products, q.cursor), q.categoryId ? eq(products.categoryId, q.categoryId) : undefined))
      .orderBy(...newest(products)).limit(q.limit + 1);
  }

  async get(companyId: string, id: string) {
    const [product] = await this.db.q.select().from(products).where(and(eq(products.id, id), eq(products.companyId, companyId)));
    if (!product) throw new AppError('not_found');
    return product;
  }

  async create(companyId: string, input: NewProduct) {
    await this.mustCategory(companyId, input.categoryId);
    const [product] = await this.db.q.insert(products).values({ ...input, companyId }).returning();
    return product!;
  }

  async update(companyId: string, id: string, edit: Partial<NewProduct>) {
    if (!Object.values(edit).some((v) => v !== undefined)) return this.get(companyId, id);
    await this.mustCategory(companyId, edit.categoryId);
    const [product] = await this.db.q.update(products).set(edit).where(and(eq(products.id, id), eq(products.companyId, companyId))).returning();
    if (!product) throw new AppError('not_found');
    return product;
  }

  /** One transaction, so either every row is saved or none. An archived product stays archived. */
  async import(companyId: string, csv: string) {
    const list = readProducts(csv);
    if (!list.length) return { created: 0, updated: 0 };
    const taken = (column: string) => sql.raw(`excluded.${column}`);
    const saved = await this.db.tx(async (tx) => {
      const categories = await this.categoryIds(tx, companyId, list.flatMap((p) => p.category ?? []));
      return tx.insert(products)
        .values(list.map(({ category, ...p }) => ({ ...p, companyId, categoryId: category ? categories.get(category.toLowerCase()) : null })))
        .onConflictDoUpdate({
          target: [products.companyId, products.sku],
          set: {
            nameEn: taken('name_en'), nameAr: taken('name_ar'), barcode: taken('barcode'), unitPriceHalalas: taken('unit_price_halalas'), weightGrams: taken('weight_grams'),
            ...(list[0]!.unit !== undefined && { unit: taken('unit') }),
            ...(list[0]!.category !== undefined && { categoryId: taken('category_id') }),
          },
        }).returning({ isNew: sql<boolean>`(xmax = 0)` }); // xmax is 0 only for a row that was just inserted
    });
    const created = saved.filter((r) => r.isNew).length;
    return { created, updated: saved.length - created };
  }

  /** Categories are matched by their English name in any case. A new one gets the same text in Arabic until the shipper changes it. */
  private async categoryIds(tx: Tx, companyId: string, names: string[]) {
    const ids = new Map<string, string>();
    for (const nameEn of names) {
      const key = nameEn.toLowerCase();
      if (ids.has(key)) continue;
      await tx.insert(productCategories).values({ companyId, nameEn, nameAr: nameEn }).onConflictDoNothing();
      const [row] = await tx.select({ id: productCategories.id }).from(productCategories)
        .where(and(eq(productCategories.companyId, companyId), sql`lower(${productCategories.nameEn}) = lower(${nameEn})`));
      ids.set(key, row!.id);
    }
    return ids;
  }

  private async mustCategory(companyId: string, id: string | null | undefined) {
    if (!id) return;
    const [found] = await this.db.q.select({ id: productCategories.id }).from(productCategories).where(and(eq(productCategories.id, id), eq(productCategories.companyId, companyId)));
    if (!found) throw new AppError('not_found', { field: 'categoryId' });
  }
}
