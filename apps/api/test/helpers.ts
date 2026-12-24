import 'reflect-metadata';
import type { CallHandler, ExecutionContext, INestApplication, NestInterceptor } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { map } from 'rxjs';
import request from 'supertest';
import { RETURNS } from '../src/common/docs';
import { AppModule } from '../src/app.module';
import { hashPassword } from '../src/auth/tokens';
import { configureApp } from '../src/bootstrap';
import { PERMISSIONS, type Role } from '../src/common/access';
import { Db } from '../src/db';
import { seedReference } from '../src/db/reference';
import * as t from '../src/db/schema';

export const PASSWORD = 'correct horse battery';
export const RIYADH = 1, JEDDAH = 2, DAMMAM = 5;
export const PLACE = { riyadh: { lat: 24.7136, lng: 46.6753 }, jeddah: { lat: 21.4858, lng: 39.1925 } };
export const JPEG = Buffer.concat([Buffer.from('ffd8ffe000104a46494600010100000100010000', 'hex'), Buffer.alloc(64)]);
const RATE = 240_000; // SAR 2,400

export type World = Awaited<ReturnType<typeof startApp>>;
let passwordHash: Promise<string> | undefined;
let counter = 0;
const next = () => ++counter;

export async function startApp() {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app: INestApplication = module.createNestApplication({ logger: ['error'] });
  configureApp(app);
  app.useGlobalInterceptors(new AnswerMatchesDocs());
  await app.listen(0, '127.0.0.1');
  const port = (app.getHttpServer().address() as AddressInfo).port;
  const db = app.get(Db);
  await reset(db);

  const http = request(app.getHttpServer());
  /** Sends a request as a user and checks the status, so a wrong answer is shown in the test. */
  const call = (token: string | null) => async (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object, ...status: [expected?: number]) => {
    // GET, PUT, PATCH and DELETE must succeed unless the test says otherwise. For a POST, the test looks at the status itself.
    const expected = status.length ? status[0] : method === 'post' ? undefined : 200;
    let r = http[method](`/v1${path}`);
    if (token) r = r.set('Authorization', `Bearer ${token}`);
    const res = await (body ? r.send(body) : r);
    if (expected !== undefined && res.status !== expected) throw new Error(`${method.toUpperCase()} ${path}: expected ${expected}, got ${res.status} ${JSON.stringify(res.body)}`);
    return res;
  };

  async function user(role: Role, companyId: string | null = null, locale = 'en') {
    passwordHash ??= hashPassword(PASSWORD);
    const n = next();
    const phone = `+9665${String(10_000_000 + n)}`;
    const [u] = await db.q.insert(t.users).values({ role, companyId, locale, phone, email: `user${n}@example.com`, fullName: `User ${n}`, passwordHash: await passwordHash, permissions: role === 'staff_agent' ? [...PERMISSIONS] : null }).returning();
    return u!;
  }
  /** The real sign-in: password, then the code from the dummy outbox. */
  async function signIn(u: { phone: string }) {
    const step1 = await http.post('/v1/auth/login').send({ login: u.phone, password: PASSWORD });
    const code = await lastCode(db, u.phone);
    const step2 = await http.post('/v1/auth/verify-code').send({ challengeId: step1.body.challengeId, code });
    if (step2.status !== 200) throw new Error(`Sign-in failed: ${JSON.stringify(step2.body)}`);
    return { token: step2.body.accessToken as string, refreshToken: step2.body.refreshToken as string, api: call(step2.body.accessToken), user: u as typeof t.users.$inferSelect };
  }
  const staff = async (role: Role = 'staff_admin') => signIn(await user(role));
  async function company(kind: 'shipper' | 'carrier', status: 'approved' | 'pending' | 'rejected' = 'approved') {
    const n = next();
    const [c] = await db.q.insert(t.companies).values({ kind, status, nameEn: `${kind} ${n}`, nameAr: `شركة ${n}`, crNumber: String(1_000_000_000 + n), phone: `+9665${20_000_000 + n}`, email: `company${n}@example.com` }).returning();
    const admin = await signIn(await user(`${kind}_admin`, c!.id));
    return { ...admin, company: c! };
  }
  async function driver(companyId: string, values: Partial<typeof t.drivers.$inferInsert> = {}) {
    const u = await user('driver', companyId);
    const n = next();
    const [d] = await db.q.insert(t.drivers).values({ companyId, userId: u.id, fullName: `Driver ${n}`, phone: u.phone, nationalId: String(1_000_000_000 + n), licenseNumber: `L${n}`, licenseExpiresOn: '2030-01-01', ...values }).returning();
    return { ...(await signIn(u)), driver: d! };
  }
  async function vehicle(companyId: string, values: Partial<typeof t.vehicles.$inferInsert> = {}) {
    const [v] = await db.q.insert(t.vehicles).values({ companyId, plate: `ABC ${1000 + next()}`, type: 'flatbed', capacityKg: 25_000, registrationExpiresOn: '2030-01-01', ...values }).returning();
    return v!;
  }
  async function location(companyId: string, cityId = RIYADH, at = PLACE.riyadh, values: Partial<typeof t.locations.$inferInsert> = {}) {
    const [l] = await db.q.insert(t.locations).values({ companyId, name: `Place ${next()}`, address: 'King Fahd Road', cityId, ...at, contactName: 'Sami', contactPhone: '+966555555555', ...values }).returning();
    return l!;
  }
  async function product(companyId: string, values: Partial<typeof t.products.$inferInsert> = {}) {
    const [p] = await db.q.insert(t.products).values({ companyId, sku: `SKU-${next()}`, nameEn: 'Water pump', nameAr: 'مضخة مياه', unitPriceHalalas: 12_550, ...values }).returning();
    return p!;
  }
  async function rate(fromCityId = RIYADH, toCityId = JEDDAH, amountHalalas = RATE) { await db.q.insert(t.deliveryRates).values({ fromCityId, toCityId, amountHalalas }); }

  /** Two approved companies, a route with a price, a driver and a truck. */
  async function market() {
    const shipper = await company('shipper'), carrier = await company('carrier');
    const [from, to, item, truck, man] = [await location(shipper.company.id), await location(shipper.company.id, JEDDAH, PLACE.jeddah), await product(shipper.company.id), await vehicle(carrier.company.id), await driver(carrier.company.id)];
    await rate();
    const stops = (toId = to.id, fromId = from.id) => [{ kind: 'pickup', locationId: fromId }, { kind: 'delivery', locationId: toId, receiverName: 'Huda', receiverPhone: '0555123456' }];
    const body = (over: Record<string, unknown> = {}) => ({
      stops: stops(), vehicleType: 'flatbed', goodsDescription: 'Pumps', weightKg: 5000,
      pickupAt: inHours(24), closesAt: inHours(12), items: [{ vehicleNo: 1, productId: item.id, quantity: 3 }], ...over });
    const book = async (over: Record<string, unknown> = {}) => (await shipper.api('post', '/bookings', body(over), 201)).body;
    /** A booking up to the step that a test needs. */
    async function trip(until: 'accepted' | 'assigned' | 'driver_accepted' | 'loading' | 'in_transit', over: Record<string, unknown> = {}) {
      const booking = await book(over);
      await carrier.api('post', `/bookings/${booking.id}/accept`, undefined, 200);
      const orderId = booking.orders[0].id as string;
      const done = async () => (await shipper.api('get', `/orders/${orderId}`)).body;
      if (until === 'accepted') return { booking, orderId, order: await done() };
      await carrier.api('post', `/orders/${orderId}/assign`, { driverId: man.driver.id, vehicleId: truck.id }, 200);
      if (until === 'assigned') return { booking, orderId, order: await done() };
      await man.api('post', `/driver/orders/${orderId}/accept`, undefined, 200);
      let order = await done();
      if (until === 'driver_accepted') return { booking, orderId, order };
      await scan(man, orderId, order.packages.map((p: { code: string }) => ({ code: p.code, stage: 'pickup', ...PLACE.riyadh })));
      if (until === 'loading') return { booking, orderId, order: await done() };
      await man.api('post', `/driver/stops/${order.stops[0].id}/complete`, { photoIds: [await upload(man.token)], ...PLACE.riyadh, completedAt: new Date().toISOString() }, 200);
      order = await done();
      return { booking, orderId, order };
    }
    return { shipper, carrier, from, to, item, truck, man, body, stops, book, trip };
  }
  async function scan(who: { api: ReturnType<typeof call> }, orderId: string, scans: Record<string, unknown>[]) {
    const res = await who.api('post', `/driver/orders/${orderId}/scans`, { scans: scans.map((s) => ({ clientKey: randomUUID(), scannedAt: new Date().toISOString(), ...s })) }, 200);
    return res.body.results as { result: string; error: { code: string; message: string } | null }[];
  }
  async function upload(token: string, content = JPEG, name = 'photo.jpg') {
    const res = await http.post('/v1/files').set('Authorization', `Bearer ${token}`).attach('file', content, name);
    if (res.status !== 201) throw new Error(`Upload failed: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body.id as string;
  }
  return { app, db, port, http, guest: call(null), user, signIn, staff, company, driver, vehicle, location, product, rate, market, scan, upload, stop: () => app.close() };
}

export async function reset(db: Db) {
  const { rows } = await db.q.execute<{ name: string }>(sql`select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname in ('public','tracking') and tablename !~ '^pings_'`);
  await db.q.execute(sql.raw(`truncate ${rows.map((r) => r.name).join(', ')} restart identity cascade`));
  await db.redis.flushdb();
  await seedReference(db.q);
}
export async function lastCode(db: Db, recipient: string) {
  const { rows } = await db.q.execute<{ body: string }>(sql`select body from outbox where recipient = ${recipient} order by id desc limit 1`);
  return rows[0]!.body.match(/\d{6}/)![0];
}
/** Swagger must tell the truth: every answer in every test is compared with its documented shape. */
class AnswerMatchesDocs implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const documented = Reflect.getMetadata(RETURNS, ctx.getHandler())?.schema;
    return next.handle().pipe(map((answer) => {
      if (!documented) return answer;
      const sent = JSON.parse(JSON.stringify(answer));
      const parsed = documented.safeParse(sent);
      const where = `${ctx.getClass().name}.${ctx.getHandler().name}`;
      if (!parsed.success) throw new Error(`${where} does not match Swagger: ${JSON.stringify(parsed.error.issues.slice(0, 3))}`);
      const extra = undocumented(sent, parsed.data);
      if (extra) throw new Error(`${where} returns a field that Swagger does not show: ${extra}`);
      return answer;
    }));
  }
}
function undocumented(sent: unknown, parsed: unknown, path = ''): string | null {
  if (sent === null || typeof sent !== 'object') return null;
  for (const [k, v] of Object.entries(sent)) {
    if (!(k in (parsed as object))) return `${path}${k}`;
    const deeper = undocumented(v, (parsed as Record<string, unknown>)[k], `${path}${k}.`);
    if (deeper) return deeper;
  }
  return null;
}
export const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
export const count = async (db: Db, from: string) => Number((await db.q.execute<{ n: number }>(sql.raw(`select count(*)::int as n from ${from}`))).rows[0]!.n);
