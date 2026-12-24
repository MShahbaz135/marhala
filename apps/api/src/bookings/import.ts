import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { Actor } from '../common/access';
import { phone, westernDigits } from '../common/dto';
import { AppError } from '../common/errors';
import { bookingNo } from '../common/numbers';
import { Db } from '../db';
import { bookings, locations, products, vehicleType } from '../db/schema';
import { parseCsv } from '../products/products';
import { BookingsService, NewBooking, NewStop } from './bookings.service';

export const HEADER = ['ref', 'pickup', 'delivery', 'receiverName', 'receiverPhone', 'vehicleType', 'vehicles', 'goods', 'weightKg', 'pickupAt', 'closesAt', 'sku', 'quantity'];
const MAX = { rows: 2000, bookings: 200 };
type Problem = { row: number; field: string; problem: string };
export type ImportResult = { saved: boolean; bookings: { ref: string; number: string | null; stops: number; vehicles: number; totalHalalas: number | null }[] };
class Undo extends Error {}

/** "2026-12-30 08:00" is a time in Saudi Arabia, because that is what people type in a spreadsheet. */
function riyadhTime(text: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/.exec(westernDigits(text));
  const d = m && new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]!.padStart(2, '0')}:${m[5]}:00+03:00`);
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
}

/** Many bookings from one spreadsheet. Rows with the same `ref` are one booking, so a booking can have several products and stops. */
@Injectable()
export class BookingImport {
  constructor(private db: Db, private bookings: BookingsService) {}

  /** All or nothing. `check` runs every rule and then undoes everything, so the preview is always true. */
  async run(actor: Actor, csv: string, check: boolean): Promise<ImportResult> {
    const problems: Problem[] = [];
    const drafts = await this.read(actor.companyId!, csv, problems);
    let result: ImportResult = { saved: !check, bookings: [] };
    try {
      await this.db.tx(async (tx) => {
        for (const { ref, row, input } of drafts) {
          try {
            const [b] = await tx.select().from(bookings).where(eq(bookings.id, await this.bookings.createIn(tx, actor, input)));
            result.bookings.push({ ref, number: check ? null : bookingNo(b!.number), stops: input.stops.length, vehicles: input.vehicleCount, totalHalalas: b!.totalHalalas });
          } catch (e) {
            if (!(e instanceof AppError)) throw e;
            const d = e.details as Problem[] | Problem | undefined;
            for (const x of Array.isArray(d) ? d : [d]) problems.push({ row, field: x?.field ?? 'ref', problem: x?.problem ?? e.message });
          }
        }
        if (problems.length || check) throw new Undo();
      });
    } catch (e) { if (!(e instanceof Undo)) throw e; }
    if (problems.length) throw new AppError('validation', problems.sort((a, b) => a.row - b.row).slice(0, 200));
    return result;
  }

  private async read(shipperId: string, csv: string, problems: Problem[]) {
    const stop = (row: number, field: string, problem: string) => new AppError('validation', [{ row, field, problem }]);
    const table = parseCsv(csv);
    if (!table) throw stop(0, 'csv', 'A quoted field is not closed or has text around it');
    const [header, ...rows] = table;
    if (header?.map((h) => h.trim()).join() !== HEADER.join()) throw stop(1, 'header', `The first line must be ${HEADER.join()}`);
    if (!rows.length || rows.length > MAX.rows) throw stop(1, 'csv', `Use 1 to ${MAX.rows} rows`);
    const places = await this.db.q.select({ id: locations.id, name: locations.name }).from(locations).where(and(eq(locations.companyId, shipperId), eq(locations.isActive, true)));
    const goods = await this.db.q.select({ id: products.id, sku: products.sku }).from(products).where(and(eq(products.companyId, shipperId), eq(products.isActive, true)));
    const skus = new Map(goods.map((p) => [p.sku, p.id]));
    const byName = Map.groupBy(places, (p) => p.name.trim().toLowerCase());

    const drafts = new Map<string, { ref: string; row: number; input: NewBooking; lines: { pickup: string; delivery: string; productId: string; quantity: number }[] }>();
    rows.forEach((cells, i) => {
      const row = i + 2, v = Object.fromEntries(HEADER.map((h, n) => [h, (cells[n] ?? '').trim()])) as Record<string, string>;
      const fail = (field: string, problem: string) => { problems.push({ row, field, problem }); };
      if (cells.length !== HEADER.length) return fail('csv', `There must be ${HEADER.length} columns`);
      const place = (field: 'pickup' | 'delivery') => {
        const found = byName.get(v[field]!.toLowerCase()) ?? [];
        if (found.length !== 1) fail(field, found.length ? 'Two of your places have this name' : 'This is not one of your saved places');
        return found[0]?.id ?? '';
      };
      if (!v.ref) return fail('ref', 'Give each booking a reference, such as A1');
      const pickup = place('pickup'), delivery = place('delivery');
      const mobile = v.receiverPhone ? phone.safeParse(v.receiverPhone) : null;
      if (mobile && !mobile.success) fail('receiverPhone', 'Use a phone number such as +966512345678');

      let draft = drafts.get(v.ref!);
      if (!draft) {
        // The first row of a booking holds its details. They may be left out in the next rows.
        const whole = (field: string, max: number, or?: number) => { const n = v[field] ? Number(westernDigits(v[field]!)) : or; if (!n || !Number.isInteger(n) || n < 1 || n > max) fail(field, `Use a whole number from 1 to ${max}`); return n ?? 0; };
        if (!vehicleType.enumValues.includes(v.vehicleType as 'flatbed')) fail('vehicleType', `Use ${vehicleType.enumValues.join(', ')}`);
        if (!v.goods || v.goods.length > 200) fail('goods', 'Say what is transported, in up to 200 characters');
        const pickupAt = riyadhTime(v.pickupAt!), closesAt = riyadhTime(v.closesAt!);
        if (!pickupAt) fail('pickupAt', 'Use a time such as 2026-12-30 08:00'); if (!closesAt) fail('closesAt', 'Use a time such as 2026-12-29 18:00');
        draft = { ref: v.ref!, row, lines: [], input: {
          stops: [], vehicleType: v.vehicleType as 'flatbed', vehicleCount: whole('vehicles', 50, 1), goodsDescription: v.goods!, weightKg: whole('weightKg', 100_000), isUrgent: false,
          pickupAt: pickupAt ?? '', closesAt: closesAt ?? '', visibility: 'all', carrierIds: [], groupIds: [], items: [],
        } };
        drafts.set(v.ref!, draft);
        if (drafts.size > MAX.bookings) throw stop(row, 'ref', `At most ${MAX.bookings} bookings in one file`);
      }
      const { stops } = draft.input;
      const add = (s: NewStop) => { if (s.locationId && !stops.some((x) => x.kind === s.kind && x.locationId === s.locationId)) stops.push(s); };
      add({ kind: 'pickup', locationId: pickup });
      add({ kind: 'delivery', locationId: delivery, receiverName: v.receiverName || undefined, receiverPhone: mobile?.data });
      if (v.sku) {
        const productId = skus.get(v.sku.toUpperCase()), quantity = Number(westernDigits(v.quantity || '1'));
        if (!productId) fail('sku', 'This product is not in your list');
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) fail('quantity', 'Use a whole number from 1 to 500');
        draft.lines.push({ pickup, delivery, productId: productId ?? '', quantity });
      }
    });
    if (problems.length) throw new AppError('validation', problems.slice(0, 200));
    // All pickups first, then the deliveries, each in the order of the file. Every vehicle gets the same load.
    return [...drafts.values()].map(({ ref, row, input, lines }) => {
      const stops = [...input.stops.filter((s) => s.kind === 'pickup'), ...input.stops.filter((s) => s.kind === 'delivery')];
      const at = (kind: string, id: string) => stops.findIndex((s) => s.kind === kind && s.locationId === id) + 1;
      const items = Array.from({ length: input.vehicleCount }, (_, n) => lines.map((l) => ({ vehicleNo: n + 1, productId: l.productId, quantity: l.quantity, pickup: at('pickup', l.pickup), delivery: at('delivery', l.delivery) }))).flat();
      return { ref, row, input: { ...input, stops, items } };
    });
  }
}
