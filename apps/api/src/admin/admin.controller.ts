import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Allow, Needs, Public, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { normalizePhone, pageOf, pageQuery, time, toPage, uuid } from '../common/dto';
import { bookingNo, orderNo } from '../common/numbers';
import { Db } from '../db';
import { activityLog, bookings, companies, drivers, locations, orders, outbox, products, userRole, users, vehicles } from '../db/schema';

const message = z.object({ id: z.int(), channel: z.enum(['sms', 'email', 'push']), recipient: z.string(), template: z.string(), locale: z.string(), subject: z.string().nullable(), body: z.string(), createdAt: time });
class MessagePageDto extends createZodDto(pageOf(message)) {}
class MessageQuery extends createZodDto(pageQuery.extend({ recipient: z.string().max(200).optional().describe('Phone or email') })) {}
class ActivityPageDto extends createZodDto(pageOf(z.object({ id: z.int(), actorId: uuid.nullable(), actorName: z.string().nullable(), action: z.string(), entity: z.string(), entityId: z.string(), subject: z.object({ nameEn: z.string(), nameAr: z.string() }).nullable().describe('The person, company, booking, order, driver, vehicle, place or product this is about'), data: z.record(z.string(), z.unknown()), createdAt: time }))) {}
class ActivityQuery extends createZodDto(pageQuery.extend({ entity: z.string().max(50).optional(), entityId: z.string().max(100).optional() })) {}
class UserPageDto extends createZodDto(pageOf(z.object({ id: uuid, fullName: z.string(), phone: z.string(), email: z.string().nullable(), role: z.enum(userRole.enumValues), isActive: z.boolean(), companyId: uuid.nullable(), companyName: z.string().nullable() }))) {}
class UserQuery extends createZodDto(pageQuery.extend({ search: z.string().trim().max(100).optional().describe('Name, phone or company') })) {}
class BoardDto extends createZodDto(z.object({
  companiesWaiting: z.int().describe('Waiting for approval'), bookingsWithoutPrice: z.int(), bookingsClosingSoon: z.int().describe('Open and closing within 2 hours'),
  ordersWithoutDriver: z.int(), tripsActive: z.int(), tripsNoSignal: z.int().describe('Active, but no GPS point for 10 minutes'), finishedToday: z.int(),
})) {}

/** The recipient may be typed as in the sign-in form: 05…, +966…, or an email. An email also finds the messages to that person's phone. */
function sentTo(db: Db, typed: string) {
  if (!typed.includes('@')) return eq(outbox.recipient, normalizePhone(typed));
  const email = typed.trim().toLowerCase();
  return or(eq(outbox.recipient, email), inArray(outbox.recipient, db.q.select({ phone: users.phone }).from(users).where(eq(sql`lower(${users.email})`, email))));
}
async function messages(db: Db, q: MessageQuery) {
  const rows = await db.q.select().from(outbox).where(and(q.recipient ? sentTo(db, q.recipient) : undefined, q.cursor ? sql`${outbox.id} < ${Number(q.cursor) || 0}` : undefined)).orderBy(desc(outbox.id)).limit(q.limit + 1);
  return toPage(rows, q.limit, (r) => r.id, (r) => r);
}

@ApiTags('Staff')
@Controller('admin')
export class AdminController {
  constructor(private db: Db) {}

  @Get('control-board') @Allow(...STAFF) @Needs('dashboard:read')
  @Doc({ summary: 'What needs attention now', returns: BoardDto })
  async board() {
    const { rows } = await this.db.q.execute(sql`select
      (select count(*)::int from companies where status = 'pending') as "companiesWaiting",
      (select count(*)::int from bookings where status = 'needs_price') as "bookingsWithoutPrice",
      (select count(*)::int from bookings where status = 'open' and closes_at between now() and now() + interval '2 hours') as "bookingsClosingSoon",
      (select count(*)::int from orders where status = 'created' and carrier_id is not null) as "ordersWithoutDriver",
      (select count(*)::int from orders where status in ('driver_accepted','loading','in_transit')) as "tripsActive",
      (select count(*)::int from orders o left join tracking.last_positions p on p.order_id = o.id where o.status in ('driver_accepted','loading','in_transit') and coalesce(p.recorded_at, o.accepted_at) < now() - interval '10 minutes') as "tripsNoSignal",
      (select count(*)::int from orders where status in ('delivered','partly_delivered','not_delivered') and (completed_at at time zone 'Asia/Riyadh')::date = (now() at time zone 'Asia/Riyadh')::date) as "finishedToday"`);
    return rows[0];
  }

  @Get('users') @Allow(...STAFF) @Needs('users:read')
  @Doc({ summary: 'Find a user', returns: UserPageDto })
  async users(@Query() q: UserQuery) {
    const typed = q.search?.replace(/[\s-]/g, ''), phone = typed && /^\+?\d{5,}$/.test(typed) ? `%${typed.replace(/^(\+|00)?(966)?0?/, '')}%` : undefined;
    const like = q.search && `%${q.search.replace(/[%_\\]/g, '\\$&')}%`;
    const rows = await this.db.q.select({ id: users.id, fullName: users.fullName, phone: users.phone, email: users.email, role: users.role, isActive: users.isActive, companyId: users.companyId, companyName: companies.nameEn })
      .from(users).leftJoin(companies, eq(companies.id, users.companyId))
      .where(and(like ? or(ilike(users.fullName, like), ilike(users.phone, like), phone ? ilike(users.phone, phone) : undefined, ilike(users.email, like), ilike(companies.nameEn, like), ilike(companies.nameAr, like)) : undefined, q.cursor ? sql`${users.id}::text > ${q.cursor}` : undefined))
      .orderBy(users.id).limit(q.limit + 1);
    return toPage(rows, q.limit, (r) => r.id, (r) => r);
  }

  @Get('activity-log') @Allow(...STAFF) @Needs('activity_log:read')
  @Doc({ summary: 'Who changed what, and when', returns: ActivityPageDto })
  async activity(@Query() q: ActivityQuery) {
    const rows = await this.db.q.select({ log: activityLog, actorName: users.fullName }).from(activityLog).leftJoin(users, eq(users.id, activityLog.actorId))
      .where(and(q.entity ? eq(activityLog.entity, q.entity) : undefined, q.entityId ? eq(activityLog.entityId, q.entityId) : undefined, q.cursor ? sql`${activityLog.id} < ${Number(q.cursor) || 0}` : undefined))
      .orderBy(desc(activityLog.id)).limit(q.limit + 1);
    const ids = (entity: string) => [...new Set(rows.filter((r) => r.log.entity === entity).map((r) => r.log.entityId))], same = (id: string, name: string) => ({ id, nameEn: name, nameAr: name });
    const [people, firms, booked, ordered, men, trucks, places, goods] = [ids('user'), ids('company'), ids('booking'), ids('order'), ids('driver'), ids('vehicle'), ids('location'), ids('product')];
    const found = (await Promise.all([
      people.length ? this.db.q.select({ id: users.id, name: users.fullName }).from(users).where(inArray(users.id, people)).then((x) => x.map((r) => same(r.id, r.name))) : [],
      firms.length ? this.db.q.select({ id: companies.id, nameEn: companies.nameEn, nameAr: companies.nameAr }).from(companies).where(inArray(companies.id, firms)) : [],
      booked.length ? this.db.q.select({ id: bookings.id, number: bookings.number }).from(bookings).where(inArray(bookings.id, booked)).then((x) => x.map((r) => same(r.id, bookingNo(r.number)))) : [],
      ordered.length ? this.db.q.select({ id: orders.id, number: orders.number }).from(orders).where(inArray(orders.id, ordered)).then((x) => x.map((r) => same(r.id, orderNo(r.number)))) : [],
      men.length ? this.db.q.select({ id: drivers.id, name: drivers.fullName }).from(drivers).where(inArray(drivers.id, men)).then((x) => x.map((r) => same(r.id, r.name))) : [],
      trucks.length ? this.db.q.select({ id: vehicles.id, name: vehicles.plate }).from(vehicles).where(inArray(vehicles.id, trucks)).then((x) => x.map((r) => same(r.id, r.name))) : [],
      places.length ? this.db.q.select({ id: locations.id, name: locations.name }).from(locations).where(inArray(locations.id, places)).then((x) => x.map((r) => same(r.id, r.name))) : [],
      goods.length ? this.db.q.select({ id: products.id, nameEn: products.nameEn, nameAr: products.nameAr }).from(products).where(inArray(products.id, goods)) : [],
    ])).flat(), subjects = new Map(found.map(({ id, ...names }) => [id, names]));
    return toPage(rows, q.limit, (r) => r.log.id, (r) => ({ ...r.log, actorName: r.actorName, subject: subjects.get(r.log.entityId) ?? null }));
  }

  @Get('outbox') @Allow('staff_admin')
  @Doc({ summary: 'Dummy SMS, email and push messages', details: 'Nothing is really sent. Every message stops here.', returns: MessagePageDto })
  outbox(@Query() q: MessageQuery) { return messages(this.db, q); }
}

/** Added only when APP_ENV is local or test (see app.module.ts), because it shows sign-in codes without a login. */
@ApiTags('Local development')
@Controller('dev')
export class DevController {
  constructor(private db: Db) {}
  @Get('messages') @Public()
  @Doc({ summary: 'Read dummy messages without signing in', details: 'Exists only on a developer computer. Use it to read your sign-in code.', returns: MessagePageDto })
  messages(@Query() q: MessageQuery) { return messages(this.db, q); }
}
