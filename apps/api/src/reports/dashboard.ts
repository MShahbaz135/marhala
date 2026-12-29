import { Controller, Get, Injectable } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { sql, SQL } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, CARRIER, Me, Needs, SHIPPER, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { time, uuid } from '../common/dto';
import { orderNo, todayInRiyadh } from '../common/numbers';
import { Db } from '../db';
import { canAccept } from '../bookings/visibility';
import { orderStatus } from '../db/schema';
import { FleetService } from '../fleet/fleet';
import { FleetDocumentsService } from '../fleet/documents';
import { ACTIVE } from '../orders/steps';

type Recent = { id: string; number: number; status: (typeof orderStatus.enumValues)[number]; from: string; to: string; updatedAt: string };

/** Orders of the reader's own company, or all of them for staff. */
export const ownOrders = (actor: Actor): SQL => actor.group === 'staff' ? sql`true`
  : actor.group === 'shipper' ? sql`o.shipper_id = ${actor.companyId}` : sql`o.carrier_id = ${actor.companyId}`;

@Injectable()
export class DashboardService {
  constructor(private db: Db, private fleet: FleetService, private documents: FleetDocumentsService) {}

  async read(actor: Actor) {
    const [counts, week, recent] = await Promise.all([this.counts(actor), this.week(actor), this.recent(actor)]);
    return { counts, week, recent };
  }

  private async counts(actor: Actor): Promise<Record<string, number>> {
    const mine = ownOrders(actor);
    const company = actor.companyId;
    const thisMonth = (column: SQL) => sql`${column} at time zone 'Asia/Riyadh' >= date_trunc('month', now() at time zone 'Asia/Riyadh')`;
    const count = (from: SQL) => sql`(select count(*)::int from ${from})`;
    const active = sql.join(ACTIVE.map((s) => sql`${s}`), sql`, `);
    const tripsActive = count(sql`orders o where ${mine} and o.status in (${active})`);
    const deliveredThisMonth = count(sql`orders o where ${mine} and o.kind = 'delivery' and o.status in ('delivered','partly_delivered') and ${thisMonth(sql`o.completed_at`)}`);
    const returnsThisMonth = count(sql`orders o where ${mine} and o.kind = 'return' and o.status <> 'cancelled' and ${thisMonth(sql`o.created_at`)}`);
    const ordersWithoutDriver = count(sql`orders o where ${mine} and o.status = 'created' and o.carrier_id is not null`);
    const run = async (columns: Record<string, SQL>) => (await this.db.q.execute<Record<string, number>>(
      sql`select ${sql.join(Object.entries(columns).map(([key, value]) => sql`${value} as ${sql.identifier(key)}`), sql`, `)}`)).rows[0]!;

    if (actor.group === 'shipper') return run({
      bookingsOpen: count(sql`bookings where shipper_id = ${company} and status = 'open'`),
      bookingsNeedPrice: count(sql`bookings where shipper_id = ${company} and status = 'needs_price'`),
      tripsActive, deliveredThisMonth, returnsThisMonth,
    });
    if (actor.group === 'staff') return run({
      companiesWaiting: count(sql`companies where status = 'pending'`),
      bookingsNeedPrice: count(sql`bookings where status = 'needs_price'`),
      ordersWithoutDriver, tripsActive, deliveredThisMonth, returnsThisMonth,
    });
    // The same rule of who may see an open booking as in the bookings service.
    const numbers = await run({
      bookingsToBrowse: count(sql`bookings where ${canAccept(company ?? '00000000-0000-0000-0000-000000000000')}`),
      ordersWithoutDriver, tripsActive, deliveredThisMonth,
    });
    const [free, expiring] = await Promise.all([this.fleet.availableDrivers(actor), this.documents.expiring(actor)]);
    return { ...numbers, driversFree: free.length, documentsExpiring: expiring.length };
  }

  /** Orders made per day, the last 14 days in Riyadh, also the days with none. */
  private async week(actor: Actor) {
    const today = todayInRiyadh();
    const { rows } = await this.db.q.execute<{ date: string; orders: number }>(sql`
      select to_char(day, 'YYYY-MM-DD') as date, count(o.id)::int as orders
      from generate_series(${today}::date - 13, ${today}::date, interval '1 day') day
      left join orders o on ${ownOrders(actor)} and o.created_at >= (day::timestamp at time zone 'Asia/Riyadh') and o.created_at < ((day::timestamp + interval '1 day') at time zone 'Asia/Riyadh')
      group by day order by day`);
    return rows;
  }

  private async recent(actor: Actor) {
    const { rows } = await this.db.q.execute<Recent>(sql`
      select o.id, o.number::int as number, o.status,
        (select name from order_stops s where s.order_id = o.id order by seq limit 1) as "from",
        (select name from order_stops s where s.order_id = o.id order by seq desc limit 1) as "to",
        greatest(o.created_at, o.accepted_at, o.completed_at, (select max(occurred_at) from order_events e where e.order_id = o.id)) as "updatedAt"
      from orders o where ${ownOrders(actor)} order by "updatedAt" desc, o.number desc limit 5`);
    return rows.map((r) => ({ ...r, number: orderNo(r.number), updatedAt: new Date(r.updatedAt).toISOString() }));
  }
}

class DashboardDto extends createZodDto(z.object({
  counts: z.record(z.string(), z.int()).describe('Shipper: bookingsOpen, bookingsNeedPrice, tripsActive, deliveredThisMonth, returnsThisMonth. Carrier: bookingsToBrowse, ordersWithoutDriver, tripsActive, driversFree, documentsExpiring, deliveredThisMonth. Staff: companiesWaiting, bookingsNeedPrice, ordersWithoutDriver, tripsActive, deliveredThisMonth, returnsThisMonth'),
  week: z.array(z.object({ date: z.string(), orders: z.int() })).describe('The last 14 days in Riyadh time'),
  recent: z.array(z.object({ id: uuid, number: z.string(), status: z.enum(orderStatus.enumValues), from: z.string(), to: z.string(), updatedAt: time })),
})) {}

@ApiTags('Reports')
@Controller('dashboard')
export class DashboardController {
  constructor(private dashboard: DashboardService) {}

  @Get() @Allow(...STAFF, ...SHIPPER, ...CARRIER) @Needs('dashboard:read')
  @Doc({ summary: 'The first screen', details: 'Numbers of your own company. Staff see the whole platform.', returns: DashboardDto, errors: ['company_not_approved'] })
  read(@Me() me: Actor) { return this.dashboard.read(me); }
}
