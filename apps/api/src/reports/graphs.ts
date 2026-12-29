import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { sql, SQL } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { canAccept, canSee } from '../bookings/visibility';
import { Actor, Allow, CARRIER, Me, Needs, SHIPPER, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { time, uuid } from '../common/dto';
import { bookingNo, todayInRiyadh } from '../common/numbers';
import { Db } from '../db';
import { companyKind } from '../db/schema';
import { FleetService } from '../fleet/fleet';
import { CURRENT_EVENTS, CurrentEvent } from '../orders/current-event';
import { ACTIVE } from '../orders/steps';
import { TrackingService } from '../tracking/tracking.controller';
import { ownOrders } from './dashboard';

const PERIODS = ['days', 'weeks', 'months'] as const;
type Period = (typeof PERIODS)[number];
type Series = { now: number[]; before: number };
type Share = { part: number; whole: number };
type Names = { nameEn: string; nameAr: string };
type Top = { from: Names | null; to: Names | null; company: Names | null; value: number };
type Waiting = { id: string; number: string | null; company: (Names & { kind: (typeof companyKind.enumValues)[number] }) | null; from: Names | null; to: Names | null; at: string; carrierHalalas: number | null };

const DAY = 86_400_000;
const SHOWN = 5;
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
/** 7 days, 8 weeks that end today, or 12 months of the calendar. `length` is the whole period, for the numbers of the time before it. */
export function bucketsOf(period: Period, today = todayInRiyadh()) {
  const t = Date.parse(today);
  if (period === 'days') return { starts: Array.from({ length: 7 }, (_, i) => day(t - (6 - i) * DAY)), step: '1 day', length: '7 days' };
  if (period === 'weeks') return { starts: Array.from({ length: 8 }, (_, i) => day(t - 6 * DAY - (7 - i) * 7 * DAY)), step: '7 days', length: '56 days' };
  const [year, month] = today.split('-').map(Number) as [number, number];
  return { starts: Array.from({ length: 12 }, (_, i) => day(Date.UTC(year, month - 12 + i, 1))), step: '1 month', length: '12 months' };
}

/** The numbers behind the graphs of the first screen. Everybody reads only their own company, staff the whole platform. */
@Injectable()
export class GraphsService {
  constructor(private db: Db, private fleet: FleetService, private tracking: TrackingService) {}

  async read(actor: Actor, period: Period) {
    const buckets = bucketsOf(period), company = actor.companyId ?? '00000000-0000-0000-0000-000000000000';
    const line = (source: SQL) => this.series(buckets, source), share = (from: SQL, taken: SQL) => this.share(buckets, from, taken);
    const since = sql`(${buckets.starts[0]}::timestamp at time zone 'Asia/Riyadh')`;
    const done = async (parts: { series: Promise<Record<string, Series>>; now: Promise<Record<string, number>>; share: Promise<{ now: Share; before: Share }>; top: Promise<Top[]>; waiting: Promise<Waiting[]> }) => {
      const [series, now, shared, top, waiting, trucks] = await Promise.all([parts.series, parts.now, parts.share, parts.top, parts.waiting, this.trucks(actor)]);
      return { period, starts: buckets.starts, series, now, share: shared, top, waiting, trucks };
    };

    if (actor.group === 'staff') return done({
      series: named({
        shippers: line(sql`select created_at as at, 1 as v from companies where kind = 'shipper'`), carriers: line(sql`select created_at as at, 1 as v from companies where kind = 'carrier'`),
        accepted: line(sql`select accepted_at as at, 1 as v from bookings where accepted_at is not null`),
      }),
      now: this.numbers(sql`count(*) filter (where kind = 'shipper')::int as "shippersWaiting", count(*) filter (where kind = 'carrier')::int as "carriersWaiting"`, sql`companies where status = 'pending'`),
      share: share(sql`bookings where true`, sql`accepted_at is not null`),
      top: this.routes(sql`b.accepted_at >= ${since}`),
      waiting: this.companies(),
    });
    if (actor.group === 'shipper') return done({
      series: named({
        booked: line(sql`select created_at as at, 1 as v from bookings where shipper_id = ${company}`), accepted: line(sql`select accepted_at as at, 1 as v from bookings where shipper_id = ${company} and accepted_at is not null`),
        delivered: line(this.delivered(actor)),
      }),
      now: this.closing(sql`shipper_id = ${company} and status = 'open' and closes_at > now()`),
      share: share(sql`bookings where shipper_id = ${company}`, sql`accepted_at is not null`),
      top: this.carriers(company, since),
      waiting: this.bookings(sql`shipper_id = ${company} and status = 'open' and closes_at > now()`, false),
    });
    // What a carrier may see is decided in one place, also here. A booking without a price was never offered.
    const offered = sql`bookings where carrier_halalas is not null and ${canSee(company)}`;
    return done({
      series: named({
        offered: line(sql`select created_at as at, 1 as v from ${offered}`), accepted: line(sql`select accepted_at as at, 1 as v from bookings where carrier_id = ${company} and accepted_at is not null`),
        income: line(this.income(company)),
      }),
      now: Promise.all([this.closing(canAccept(company)), this.fleet.availableDrivers(actor), this.numbers(sql`count(distinct driver_id)::int as "driversDriving"`, sql`orders where carrier_id = ${company} and status in (${list(ACTIVE)})`)])
        .then(([closing, free, driving]) => ({ ...closing, driversFree: free.length, ...driving })),
      share: share(offered, sql`carrier_id = ${company}`),
      top: this.cities(canAccept(company)),
      waiting: this.bookings(canAccept(company), true),
    });
  }

  /** `source` gives `at` and `v`. Adds up every bucket, and the same time before the period, so that a half month is compared with a half month. */
  private async series({ starts, step, length }: ReturnType<typeof bucketsOf>, source: SQL): Promise<Series> {
    const { rows } = await this.db.q.execute<Series>(sql`
      with x as (select at at time zone 'Asia/Riyadh' as at, v from (${source}) s where at >= ((${starts[0]}::timestamp - ${length}::interval) at time zone 'Asia/Riyadh')),
        b as (select day, coalesce(sum(x.v), 0)::float8 as v from generate_series(${starts[0]}::timestamp, ${starts.at(-1)}::timestamp, ${step}::interval) day
          left join x on x.at >= day and x.at < day + ${step}::interval group by day)
      select (select json_agg(v order by day) from b) as now,
        (select coalesce(sum(v), 0)::float8 from x where x.at < (now() at time zone 'Asia/Riyadh') - ${length}::interval) as before`);
    return rows[0]!;
  }

  /** Of the bookings made in the period: how many were taken. */
  private async share({ starts, length }: ReturnType<typeof bucketsOf>, from: SQL, taken: SQL) {
    const first = sql`${starts[0]}::timestamp`, local = sql`(created_at at time zone 'Asia/Riyadh')`;
    const now = sql`${local} >= ${first}`, before = sql`${local} >= ${first} - ${length}::interval and ${local} < (now() at time zone 'Asia/Riyadh') - ${length}::interval`;
    const { rows } = await this.db.q.execute<{ a: number; b: number; c: number; d: number }>(sql`
      select count(*) filter (where ${now} and ${taken})::int as a, count(*) filter (where ${now})::int as b, count(*) filter (where ${before} and ${taken})::int as c, count(*) filter (where ${before})::int as d
      from ${from} and created_at >= ((${first} - ${length}::interval) at time zone 'Asia/Riyadh')`);
    const r = rows[0]!;
    return { now: { part: r.a, whole: r.b }, before: { part: r.c, whole: r.d } };
  }

  private async numbers(columns: SQL, from: SQL) { return (await this.db.q.execute<Record<string, number>>(sql`select ${columns} from ${from}`)).rows[0]!; }
  private closing(open: SQL) {
    const today = sql`(closes_at at time zone 'Asia/Riyadh')::date = ${todayInRiyadh()}::date`;
    return this.numbers(sql`count(*) filter (where ${today})::int as "closeToday", count(*) filter (where not ${today})::int as "closeLater"`, sql`bookings where ${open}`);
  }
  private delivered(actor: Actor) { return sql`select o.completed_at as at, 1 as v from orders o where ${ownOrders(actor)} and o.kind = 'delivery' and o.status in ('delivered', 'partly_delivered') and o.completed_at is not null`; }
  /** The carrier's part of every finished order, divided like `rowMoney` in reports.ts. */
  private income(company: string) {
    return sql`select o.completed_at as at, case when o.kind = 'return' then coalesce(o.return_carrier_halalas, 0)
        else coalesce(b.carrier_halalas / b.vehicle_count + case when o.vehicle_no = 1 then b.carrier_halalas % b.vehicle_count else 0 end, 0) end as v
      from orders o join bookings b on b.id = o.booking_id where o.carrier_id = ${company} and o.completed_at is not null and o.status <> 'cancelled' and b.status <> 'cancelled'`;
  }

  /** What every truck does now. Uses the same answer as the live map, so the two never differ. */
  private async trucks(actor: Actor): Promise<Record<CurrentEvent, number>> {
    const [live, { waiting }] = await Promise.all([this.tracking.live(actor), this.numbers(sql`count(*)::int as waiting`, sql`orders o where ${ownOrders(actor)} and o.carrier_id is not null and o.status in ('created', 'assigned')`)]);
    const counts = Object.fromEntries(CURRENT_EVENTS.map((e) => [e, 0])) as Record<CurrentEvent, number>;
    for (const { event } of live) counts[event.type]++;
    return { ...counts, waiting: waiting! };
  }

  private async tops(columns: SQL, rest: SQL): Promise<Top[]> {
    const { rows } = await this.db.q.execute<Partial<Top> & { value: number }>(sql`select ${columns}, count(*)::int as value ${rest} order by value desc, 1 limit ${SHOWN}`);
    return rows.map((r) => ({ from: null, to: null, company: null, ...r }));
  }
  private routes(where: SQL) { return this.tops(sql`${names('f')} as "from", ${names('l')} as "to"`, sql`from bookings b ${ends} where ${where} group by f.id, f.name_en, f.name_ar, l.id, l.name_en, l.name_ar`); }
  private carriers(company: string, since: SQL) { return this.tops(sql`${names('c')} as company`, sql`from bookings b join companies c on c.id = b.carrier_id where b.shipper_id = ${company} and b.accepted_at >= ${since} group by c.id`); }
  private cities(open: SQL) { return this.tops(sql`${names('f')} as "from"`, sql`from (select id from bookings where ${open}) b ${ends} group by f.id, f.name_en, f.name_ar`); }

  /** What closes first stands first. The price is only for the carrier who may accept it. */
  private async bookings(open: SQL, price: boolean): Promise<Waiting[]> {
    const { rows } = await this.db.q.execute<{ id: string; number: number; from: Names; to: Names; at: string; pay: number | null }>(sql`
      select b.id, b.number::int as number, ${names('f')} as "from", ${names('l')} as "to", b.closes_at as at, b.carrier_halalas::float8 as pay
      from (select * from bookings where ${open} order by closes_at, number limit ${SHOWN}) b ${ends} order by b.closes_at, b.number`);
    return rows.map((r) => ({ id: r.id, number: bookingNo(r.number), company: null, from: r.from, to: r.to, at: new Date(r.at).toISOString(), carrierHalalas: price ? r.pay : null }));
  }
  /** Who waits longest stands first. */
  private async companies(): Promise<Waiting[]> {
    const { rows } = await this.db.q.execute<{ id: string; nameEn: string; nameAr: string; kind: 'shipper' | 'carrier'; at: string }>(sql`
      select id, name_en as "nameEn", name_ar as "nameAr", kind, created_at as at from companies where status = 'pending' order by created_at, id limit ${SHOWN}`);
    return rows.map((r) => ({ id: r.id, number: null, company: { nameEn: r.nameEn, nameAr: r.nameAr, kind: r.kind }, from: null, to: null, at: new Date(r.at).toISOString(), carrierHalalas: null }));
  }
}
const list = (values: string[]) => sql.join(values.map((v) => sql`${v}`), sql`, `);
const names = (table: 'f' | 'l' | 'c') => sql`json_build_object('nameEn', ${sql.identifier(table)}.name_en, 'nameAr', ${sql.identifier(table)}.name_ar)::jsonb`;
/** The city of the first and of the last stop. */
const ends = sql`cross join lateral (select c.* from booking_stops s join cities c on c.id = s.city_id where s.booking_id = b.id order by s.seq limit 1) f
  cross join lateral (select c.* from booking_stops s join cities c on c.id = s.city_id where s.booking_id = b.id order by s.seq desc limit 1) l`;
async function named(all: Record<string, Promise<Series>>) { return Object.fromEntries(await Promise.all(Object.entries(all).map(async ([k, v]) => [k, await v] as const))); }

const both = z.object({ nameEn: z.string(), nameAr: z.string() }).nullable();
const part = z.object({ part: z.int(), whole: z.int() });
class GraphsQuery extends createZodDto(z.object({ period: z.enum(PERIODS).default('days').describe('7 days, 8 weeks or 12 months, the running one included') })) {}
class GraphsDto extends createZodDto(z.object({
  period: z.enum(PERIODS), starts: z.array(z.iso.date()).describe('First day of every bucket, in Riyadh time'),
  series: z.record(z.string(), z.object({ now: z.array(z.int()).describe('One number for every bucket'), before: z.int().describe('The total of the same time before the period') }))
    .describe('Staff: shippers, carriers, accepted. Shipper: booked, accepted, delivered. Carrier: offered, accepted, income (halalas of finished orders)'),
  now: z.record(z.string(), z.int()).describe('Staff: shippersWaiting, carriersWaiting. Shipper: closeToday, closeLater. Carrier: closeToday, closeLater, driversFree, driversDriving'),
  share: z.object({ now: part, before: part }).describe('Of the bookings made in the period: how many were accepted. Carrier: accepted by you, of those you could see'),
  top: z.array(z.object({ from: both, to: both, company: both, value: z.int() })).describe('Staff: busiest routes. Shipper: who accepts your bookings. Carrier: cities with work now'),
  waiting: z.array(z.object({ id: uuid, number: z.string().nullable(), company: z.object({ nameEn: z.string(), nameAr: z.string(), kind: z.enum(companyKind.enumValues) }).nullable(), from: both, to: both, at: time, carrierHalalas: z.int().nullable() }))
    .describe('Staff: companies that wait for approval, `at` is when they signed up. Others: open bookings, `at` is when they close'),
  trucks: z.object(Object.fromEntries(CURRENT_EVENTS.map((e) => [e, z.int()])) as Record<CurrentEvent, z.ZodInt>).describe('How many trucks do what now'),
})) {}

@ApiTags('Reports')
@Controller('dashboard/graphs')
export class GraphsController {
  constructor(private graphs: GraphsService) {}

  @Get() @Allow(...STAFF, ...SHIPPER, ...CARRIER) @Needs('dashboard:read')
  @Doc({ summary: 'The graphs of the first screen', details: 'Numbers of your own company. Staff see the whole platform.', returns: GraphsDto, errors: ['validation', 'company_not_approved'] })
  read(@Me() me: Actor, @Query() q: GraphsQuery) { return this.graphs.read(me, q.period); }
}
