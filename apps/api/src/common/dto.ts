import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const uuid = z.uuid();
export const halalas = z.int().min(0).max(1_000_000_000_000).describe('Money in halalas. 2450 means SAR 24.50');
export const phone = z.string().transform(normalizePhone).pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use a phone number such as +966512345678')).meta({ type: 'string', example: '+966512345678' });
export const email = z.string().trim().toLowerCase().pipe(z.email()).meta({ type: 'string', format: 'email', example: 'ops@example.com' });
export const name = z.string().trim().min(2).max(120);
export const lat = z.number().min(-90).max(90);
export const lng = z.number().min(-180).max(180);
export const isoTime = z.iso.datetime({ offset: true }).describe('Time in UTC, such as 2026-12-23T08:00:00Z');
export const isoDate = z.iso.date();
export const point = z.object({ lat, lng });
export const time = z.iso.datetime().meta({ example: '2026-12-23T08:00:00.000Z' });

/** Accepts 05…, 5…, 9665… and +9665…, with spaces or dashes, and Arabic digits. */
export function normalizePhone(raw: string): string {
  let v = westernDigits(raw).replace(/[\s()-]/g, '');
  if (v.startsWith('00')) v = '+' + v.slice(2);
  if (/^05\d{8}$/.test(v)) v = '+966' + v.slice(1);
  else if (/^5\d{8}$/.test(v)) v = '+966' + v;
  else if (/^966\d{9}$/.test(v)) v = '+' + v;
  return v;
}
export const westernDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

export class IdParam extends createZodDto(z.object({ id: uuid })) {}
export const pageQuery = z.object({
  cursor: z.string().max(100).optional().describe('`nextCursor` from the previous page'),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export const pageOf = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), nextCursor: z.string().nullable() });
const total = z.int().describe('Rows on all pages together');
export const pageNumber = z.coerce.number().int().min(1).max(100_000);
/** For a list with page numbers. The other lists use a cursor and "Show more". */
export const numberedQuery = z.object({ page: pageNumber.default(1), limit: pageQuery.shape.limit });
export const numberedPageOf = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), total });
/** Both ways: the phone app reads on with the cursor, the web asks for a page by its number. */
export const eitherPageOf = <T extends z.ZodType>(item: T) => pageOf(item).extend({ total });
export class OkDto extends createZodDto(z.object({ ok: z.literal(true) })) {}
export class ErrorDto extends createZodDto(z.object({
  code: z.string().meta({ example: 'validation' }), message: z.string().describe('In English or Arabic, by Accept-Language'), details: z.unknown().optional(),
})) {}

/** Pages use one extra row to know whether more exist. The cursor is the last row's number. */
export function toPage<R, T>(rows: R[], limit: number, cursorOf: (r: R) => string | number, map: (r: R) => T) {
  const more = rows.length > limit;
  const items = more ? rows.slice(0, limit) : rows;
  return { items: items.map(map), nextCursor: more ? String(cursorOf(items[items.length - 1]!)) : null };
}
