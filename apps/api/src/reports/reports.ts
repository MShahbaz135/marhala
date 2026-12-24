import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { showPrice } from '../bookings/bookings.controller';
import type { Actor } from '../common/access';
import { AppError } from '../common/errors';
import { bookingNo, orderNo, todayInRiyadh } from '../common/numbers';
import { Db } from '../db';
import { orderKind, orderStatus } from '../db/schema';
import { ownOrders } from './dashboard';

export type Filters = { from?: string; to?: string; companyId?: string; status?: (typeof orderStatus.enumValues)[number] };
type Money = { carrierHalalas: number; marginHalalas: number; vatHalalas: number; totalHalalas: number };
type Raw = {
  id: string; number: number; booking: number; bookingStatus: string; vehicleNo: number; vehicleCount: number;
  kind: (typeof orderKind.enumValues)[number]; status: (typeof orderStatus.enumValues)[number]; createdAt: string; completedAt: string | null;
  shipperId: string; shipperEn: string; shipperAr: string; carrierId: string | null; carrierEn: string | null; carrierAr: string | null;
  driverId: string | null; driver: string | null; plate: string | null; from: string; to: string; fromCity: number; toCity: number; stops: number;
  packages: number; delivered: number; missing: number;
  carrierHalalas: number | null; marginHalalas: number | null; vatHalalas: number | null; totalHalalas: number | null;
  returnCarrier: number | null; returnMargin: number | null; returnVat: number | null; returnTotal: number | null;
};
const DAY = 86_400_000;
export const MAX_DAYS = 366;

/** Both dates are whole days in Riyadh. Without them: the last 30 days. */
export function period(q: Filters) {
  const to = q.to ?? todayInRiyadh();
  const from = q.from ?? new Date(Date.parse(to) - 29 * DAY).toISOString().slice(0, 10);
  const days = (Date.parse(to) - Date.parse(from)) / DAY + 1;
  if (days < 1 || days > MAX_DAYS) throw new AppError('validation', [{ field: 'to', problem: days < 1 ? 'Must not be before `from`' : `At most ${MAX_DAYS} days` }]);
  return { from, to };
}

/**
 * The money of one row. A booking's price covers all its vehicles, so it is divided exactly: the first vehicle takes the remainder.
 * A return has money only when staff decided to charge it. A cancelled booking or return has none.
 */
export function rowMoney(r: Raw): Money | null {
  if (r.kind === 'return') {
    return r.status === 'cancelled' || r.returnCarrier === null ? null
      : { carrierHalalas: r.returnCarrier, marginHalalas: r.returnMargin!, vatHalalas: r.returnVat!, totalHalalas: r.returnTotal! };
  }
  if (r.bookingStatus === 'cancelled' || r.carrierHalalas === null) return null;
  const share = (amount: number) => Math.floor(amount / r.vehicleCount) + (r.vehicleNo === 1 ? amount % r.vehicleCount : 0);
  const carrierHalalas = share(r.carrierHalalas), marginHalalas = share(r.marginHalalas!), vatHalalas = share(r.vatHalalas!);
  // Added from the parts, so that each row adds up too.
  return { carrierHalalas, marginHalalas, vatHalalas, totalHalalas: carrierHalalas + marginHalalas + vatHalalas };
}
const hidden = { carrierHalalas: null, marginHalalas: null, vatHalalas: null, totalHalalas: null };

@Injectable()
export class ReportsService {
  constructor(private db: Db) {}

  /** Newest first. Without `limit` every order of the period is read. */
  private async read(actor: Actor, q: Filters, page: { cursor?: string; limit?: number } = {}) {
    const { from, to } = period(q);
    const { rows } = await this.db.q.execute<Raw>(sql`
      select o.id, o.number::int as number, b.number::int as booking, b.status as "bookingStatus", o.vehicle_no as "vehicleNo", b.vehicle_count as "vehicleCount",
        o.kind, o.status, o.created_at as "createdAt", o.completed_at as "completedAt",
        o.shipper_id as "shipperId", s.name_en as "shipperEn", s.name_ar as "shipperAr", o.carrier_id as "carrierId", c.name_en as "carrierEn", c.name_ar as "carrierAr",
        o.driver_id as "driverId", d.full_name as driver, v.plate,
        first.name as "from", last.name as "to", first.city_id as "fromCity", last.city_id as "toCity",
        (select count(*)::int from order_stops x where x.order_id = o.id) as stops,
        p.packages, p.delivered, p.missing,
        b.carrier_halalas::float8 as "carrierHalalas", b.margin_halalas::float8 as "marginHalalas", b.vat_halalas::float8 as "vatHalalas", b.total_halalas::float8 as "totalHalalas",
        o.return_carrier_halalas::float8 as "returnCarrier", o.return_margin_halalas::float8 as "returnMargin", o.return_vat_halalas::float8 as "returnVat", o.return_total_halalas::float8 as "returnTotal"
      from orders o
      join bookings b on b.id = o.booking_id
      join companies s on s.id = o.shipper_id
      left join companies c on c.id = o.carrier_id
      left join drivers d on d.id = o.driver_id
      left join vehicles v on v.id = o.vehicle_id
      cross join lateral (select name, city_id from order_stops x where x.order_id = o.id order by seq limit 1) first
      cross join lateral (select name, city_id from order_stops x where x.order_id = o.id order by seq desc limit 1) last
      cross join lateral (select count(*)::int as packages, count(*) filter (where delivery_status = 'delivered')::int as delivered,
        count(*) filter (where delivery_status = 'missing')::int as missing from packages x where x.order_id = o.id) p
      where ${ownOrders(actor)}
        and o.created_at >= (${from}::date::timestamp at time zone 'Asia/Riyadh') and o.created_at < ((${to}::date + 1)::timestamp at time zone 'Asia/Riyadh')
        ${q.companyId ? sql`and (o.shipper_id = ${q.companyId} or o.carrier_id = ${q.companyId})` : sql``}
        ${q.status ? sql`and o.status = ${q.status}` : sql``}
        ${page.cursor ? sql`and o.number < ${Number(page.cursor) || 0}` : sql``}
      order by o.number desc
      ${page.limit ? sql`limit ${page.limit + 1}` : sql``}`);
    return rows;
  }

  row(actor: Actor, r: Raw) {
    return {
      id: r.id, number: orderNo(r.number), booking: bookingNo(r.booking),
      shipper: { id: r.shipperId, nameEn: r.shipperEn, nameAr: r.shipperAr },
      carrier: r.carrierId ? { id: r.carrierId, nameEn: r.carrierEn!, nameAr: r.carrierAr! } : null,
      driver: r.driver, plate: r.plate, from: r.from, to: r.to, stops: r.stops, kind: r.kind, status: r.status,
      createdAt: new Date(r.createdAt).toISOString(), completedAt: r.completedAt ? new Date(r.completedAt).toISOString() : null,
      packages: r.packages, delivered: r.delivered, price: showPrice(actor, rowMoney(r) ?? hidden),
    };
  }

  orders(actor: Actor, q: Filters & { cursor?: string; limit: number }) { return this.read(actor, q, q); }
  all(actor: Actor, q: Filters) { return this.read(actor, q); }

  async summary(actor: Actor, q: Filters) {
    const rows = await this.read(actor, q);
    const live = rows.filter((r) => r.status !== 'cancelled');
    const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
    const money = rows.flatMap((r) => rowMoney(r) ?? []);
    const routes = new Map<string, { from: number; to: number; orders: number }>();
    for (const r of live.filter((r) => r.kind === 'delivery')) {
      const key = `${r.fromCity}-${r.toCity}`;
      const route = routes.get(key) ?? { from: r.fromCity, to: r.toCity, orders: 0 };
      routes.set(key, { ...route, orders: route.orders + 1 });
    }
    const { rows: cityRows } = await this.db.q.execute<{ id: number; nameEn: string; nameAr: string }>(sql`select id, name_en as "nameEn", name_ar as "nameAr" from cities`);
    const city = new Map(cityRows.map((c) => [c.id, { nameEn: c.nameEn, nameAr: c.nameAr }]));
    return {
      orders: { total: rows.length, byStatus: Object.fromEntries(orderStatus.enumValues.map((s) => [s, rows.filter((r) => r.status === s).length])) },
      packages: {
        delivered: sum(live.filter((r) => r.kind === 'delivery').map((r) => r.delivered)),
        returned: sum(live.filter((r) => r.kind === 'return').map((r) => r.packages)),
        missing: sum(live.map((r) => r.missing)),
      },
      drivers: new Set(live.flatMap((r) => r.driverId ?? [])).size,
      money: showPrice(actor, {
        carrierHalalas: sum(money.map((m) => m.carrierHalalas)), marginHalalas: sum(money.map((m) => m.marginHalalas)),
        vatHalalas: sum(money.map((m) => m.vatHalalas)), totalHalalas: sum(money.map((m) => m.totalHalalas)),
      }),
      topRoutes: [...routes.values()].sort((a, b) => b.orders - a.orders || a.from - b.from || a.to - b.to).slice(0, 5)
        .map((r) => ({ from: city.get(r.from)!, to: city.get(r.to)!, orders: r.orders })),
    };
  }

  /** For Excel: a BOM so that Arabic opens correctly, money in riyals, times in Riyadh. */
  csv(actor: Actor, rows: Raw[]) {
    const price = showPrice(actor, { carrierHalalas: 0, marginHalalas: 0, vatHalalas: 0, totalHalalas: 0 });
    const money = (Object.keys(price) as (keyof typeof price)[]).filter((k) => price[k] !== null);
    const header = ['number', 'booking', 'shipper', 'carrier', 'driver', 'plate', 'from', 'to', 'stops', 'kind', 'status', 'createdAt', 'completedAt', 'packages', 'delivered',
      ...money.map((k) => k.replace('Halalas', 'Sar'))];
    const local = (iso: string | null) => iso ? new Date(Date.parse(iso) + 3 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ') : '';
    const ar = actor.locale === 'ar';
    const lines = rows.map((raw) => {
      const r = this.row(actor, raw);
      const nameOf = (c: typeof r.carrier) => c ? (ar ? c.nameAr : c.nameEn) : '';
      return [r.number, r.booking, nameOf(r.shipper), nameOf(r.carrier), r.driver ?? '', r.plate ?? '', r.from, r.to, r.stops, r.kind, r.status, local(r.createdAt), local(r.completedAt), r.packages, r.delivered,
        ...money.map((k) => r.price[k] === null ? '' : (r.price[k]! / 100).toFixed(2))];
    });
    return '\uFEFF' + [header, ...lines].map((line) => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }
}

/** A leading quote stops a spreadsheet from running the cell as a formula. */
export function csvCell(value: string | number): string {
  const text = String(value).replace(/^(?=[=+\-@\t\r])/, "'");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
