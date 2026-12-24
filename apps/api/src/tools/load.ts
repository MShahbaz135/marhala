import { ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { sql } from 'drizzle-orm';
import { io } from 'socket.io-client';

/**
 * Load test: 1,000 trucks send GPS while people book, accept and watch the map. It answers one question: does GPS slow down booking?
 * It uses its own database, Redis number and port, and starts its own API and GPS worker.
 */
const TRUCKS = Number(process.env.TRUCKS ?? 1000), SECONDS = Number(process.env.SECONDS ?? 20);
const EVERY = Number(process.env.EVERY_SECONDS ?? 3); // the real app sends every 30 seconds, so this is ten times harder
const BOOKINGS_PER_SECOND = 5, PORT = 4200;
if (existsSync(resolve('../../.env'))) process.loadEnvFile(resolve('../../.env'));
Object.assign(process.env, {
  APP_ENV: 'local', PORT: String(PORT), DATABASE_URL: (process.env.DATABASE_URL ?? 'postgres://freight:freight@localhost:5440/freight').replace(/\/[^/]+$/, '/freight_load_test'),
  REDIS_URL: (process.env.REDIS_URL ?? 'redis://localhost:6390/0').replace(/\/\d+$/, '/8'), API_URL: `http://localhost:${PORT}/v1`,
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const at = (all: number[], part: number) => Math.round([...all].sort((a, b) => a - b)[Math.min(all.length - 1, Math.floor(all.length * part))] ?? NaN);
const show = (name: string, all: number[]) => console.log(`  ${name.padEnd(34)} ${String(all.length).padStart(6)} times   middle ${String(at(all, 0.5)).padStart(4)} ms   95% under ${String(at(all, 0.95)).padStart(4)} ms   slowest ${String(at(all, 1)).padStart(4)} ms`);

async function main() {
  // These read the settings when they load, so they load only now.
  const { setupDatabase } = await import('../db/setup.js');
  const { Db } = await import('../db/index.js');
  const { seedReference } = await import('../db/reference.js');
  const { signAccess } = await import('../auth/tokens.js');
  const { call } = await import('./client.js');
  await setupDatabase(process.env.DATABASE_URL, true);
  const db = new Db();
  await db.redis.flushdb();
  await seedReference(db.q);

  console.log(`Preparing ${TRUCKS} trucks on the road…`);
  await db.q.execute(sql`insert into companies (kind, status, name_en, name_ar, cr_number, phone, email) values ('shipper','approved','Load shipper','شاحن','1000000001','+966110000001','s@example.com'), ('carrier','approved','Load carrier','ناقل','1000000002','+966110000002','c@example.com')`);
  await db.q.execute(sql`insert into delivery_rates (from_city_id, to_city_id, amount_halalas) values (1, 2, 240000)`);
  await db.q.execute(sql`insert into users (phone, full_name, password_hash, role, company_id) select '+9665' || (10000000 + n), 'User ' || n, 'none', (case n when 0 then 'shipper_admin' when 1 then 'carrier_admin' else 'driver' end)::user_role, (select id from companies where kind = (case n when 0 then 'shipper' else 'carrier' end)::company_kind) from generate_series(0, ${TRUCKS + 1}::int) n`);
  await db.q.execute(sql`insert into drivers (company_id, user_id, full_name, phone, national_id, license_number, license_expires_on) select company_id, id, full_name, phone, right(phone, 10), phone, '2030-01-01' from users where role = 'driver'`);
  await db.q.execute(sql`insert into vehicles (company_id, plate, type, capacity_kg, registration_expires_on) select c.id, 'LOD ' || n, 'flatbed', 25000, '2030-01-01' from companies c, generate_series(1, ${TRUCKS}::int) n where c.kind = 'carrier'`);
  await db.q.execute(sql`insert into locations (company_id, name, address, city_id, lat, lng, contact_name, contact_phone) select c.id, x.name, 'Road 1', x.city, x.lat, x.lng, 'Sami', '+966555555555' from companies c, (values ('From', 1, 24.7136, 46.6753), ('To', 2, 21.4858, 39.1925)) x(name, city, lat, lng) where c.kind = 'shipper'`);
  const { rows: sessions } = await db.q.execute<{ id: string; user_id: string; role: string }>(sql`with s as (insert into sessions (user_id, token_hash, expires_at) select id, id::text, now() + interval '1 day' from users returning id, user_id) select s.*, u.role from s join users u on u.id = s.user_id order by u.phone`);
  const [shipper, carrier, ...drivers] = await Promise.all(sessions.map(async (s) => ({ userId: s.user_id, token: await signAccess(s.user_id, s.id) })));

  const programs: ChildProcess[] = ['main', 'worker'].map((name) => spawn(process.execPath, [resolve(__dirname, `../${name}.js`)], { env: process.env, stdio: ['ignore', 'ignore', 'inherit'] }));
  const socket = io(`http://localhost:${PORT}/live`, { autoConnect: false, transports: ['websocket'], auth: { token: shipper!.token } });
  try {
    for (let i = 0; !(await fetch(`${process.env.API_URL}/health`).then((r) => r.ok, () => false)); i++) { if (i > 60) throw new Error('The API did not start.'); await wait(250); }
    const { items: places } = await call('GET', '/locations?limit=10', shipper!.token);
    const place = (name: string) => places.find((p: { name: string }) => p.name === name).id;
    const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
    const booking = () => ({ stops: [{ kind: 'pickup', locationId: place('From') }, { kind: 'delivery', locationId: place('To'), receiverName: 'Huda', receiverPhone: '+966555123456' }], vehicleType: 'flatbed', goodsDescription: 'Pumps', weightKg: 5000, pickupAt: inHours(24), closesAt: inHours(12), items: [] });

    // One real booking is the pattern. The other trips are copies of it, already on the road.
    const pattern = await call('POST', '/bookings', shipper!.token, booking());
    await call('POST', `/bookings/${pattern.id}/accept`, carrier!.token);
    await db.q.execute(sql`with b as (insert into bookings (shipper_id, created_by, status, vehicle_type, vehicle_count, goods_description, weight_kg, pickup_at, closes_at, carrier_id, accepted_at) select shipper_id, created_by, 'in_progress', vehicle_type, 1, goods_description, weight_kg, pickup_at, closes_at, carrier_id, accepted_at from bookings, generate_series(1, ${TRUCKS}::int) where id = ${pattern.id} returning id, shipper_id, carrier_id),
      n as (select *, row_number() over () as n from b), d as (select id, row_number() over (order by phone) as n from drivers), v as (select id, row_number() over () as n from vehicles),
      o as (insert into orders (booking_id, vehicle_no, shipper_id, carrier_id, driver_id, vehicle_id, status, accepted_at) select n.id, 1, shipper_id, carrier_id, d.id, v.id, 'in_transit', now() - interval '1 hour' from n join d using (n) join v using (n) returning id)
      insert into order_stops (order_id, seq, kind, name, address, city_id, lat, lng, inner_radius_m, outer_radius_m, status) select o.id, s.seq, s.kind, s.name, s.address, s.city_id, s.lat, s.lng, s.inner_radius_m, s.outer_radius_m, 'pending' from o, order_stops s where s.order_id = ${pattern.orders[0].id}`);
    await db.q.execute(sql`analyze`);
    const { rows: trips } = await db.q.execute<{ id: string; user_id: string }>(sql`select o.id, d.user_id from orders o join drivers d on d.id = o.driver_id where o.status = 'in_transit'`);
    const tokens = new Map(drivers.map((d) => [d.userId, d.token]));

    const errors: string[] = [];
    const timed = async (into: number[], work: () => Promise<unknown>) => { const t = performance.now(); try { await work(); into.push(performance.now() - t); } catch (e) { errors.push((e as Error).message); } };
    /** People at work: book, accept, open the live map. New work starts on time even when the last answer is slow. */
    async function people(seconds: number) {
      const book: number[] = [], accept: number[] = [], map: number[] = [], running: Promise<unknown>[] = [];
      for (let i = 0; i < seconds * BOOKINGS_PER_SECOND; i++) {
        running.push((async () => {
          let id = '';
          await timed(book, async () => { id = (await call('POST', '/bookings', shipper!.token, booking())).id; });
          if (id) await timed(accept, () => call('POST', `/bookings/${id}/accept`, carrier!.token));
        })());
        if (i % (BOOKINGS_PER_SECOND * 2) === 0) running.push(timed(map, () => call('GET', '/tracking/live', shipper!.token)));
        await wait(1000 / BOOKINGS_PER_SECOND);
      }
      await Promise.all(running);
      return { book, accept, map };
    }
    await people(3); // warm up
    console.log(`\nWithout GPS`);
    const before = await people(SECONDS);
    show('Create a booking', before.book); show('Accept a booking', before.accept); show('Open the live map', before.map);

    const delay: number[] = [], send: number[] = [];
    socket.on('trip', (t: { position?: { recordedAt: string } }) => { if (t.position) delay.push(Date.now() - Date.parse(t.position.recordedAt)); });
    await new Promise<void>((ok, no) => { socket.once('connect', ok); socket.once('connect_error', no); socket.connect(); });
    let sending = true, sent = 0;
    const fleet = Promise.all(trips.map(async (trip, i) => {
      await wait((i / trips.length) * EVERY * 1000);
      for (let n = 0; sending; n++) {
        const next = wait(EVERY * 1000);
        const ping = { lat: 23.5 + (i % 100) / 100 + n * 0.0005, lng: 43 + i / 1000, speedKmh: 85, heading: 200, accuracyM: 8, recordedAt: new Date().toISOString() };
        await timed(send, async () => { const answer = await call('POST', '/driver/locations', tokens.get(trip.user_id), { orderId: trip.id, pings: [ping] }); sent += answer.accepted; });
        await next;
      }
    }));
    await wait(EVERY * 1000);
    const during = await people(SECONDS);
    sending = false; await fleet;
    const count = async () => Number((await db.q.execute<{ n: string }>(sql`select count(*) as n from tracking.pings`)).rows[0]!.n);
    for (let i = 0; (await count()) < sent && i < 40; i++) await wait(250);
    const saved = await count();
    console.log(`\nWith ${TRUCKS} trucks, ${Math.round(TRUCKS / EVERY)} GPS points every second`);
    show('Create a booking', during.book); show('Accept a booking', during.accept); show('Open the live map', during.map); show('Phone sends a GPS point', send); show('GPS point reaches an open map', delay);
    console.log(`  GPS points sent ${sent}, saved ${saved}\n`);

    const checks: [string, boolean][] = [
      ['No request failed', errors.length === 0], ['Every GPS point is saved', sent > 0 && saved === sent],
      ['Booking and accepting stay under 300 ms (95%)', at(during.book, 0.95) < 300 && at(during.accept, 0.95) < 300],
      ['The live map opens in under 1.5 seconds (95%)', at(during.map, 0.95) < 1500], ['Trucks move on the map within 2 seconds (95%)', delay.length > 0 && at(delay, 0.95) < 2000],
    ];
    for (const [name, ok] of checks) console.log(`  ${ok ? 'pass' : 'FAIL'}  ${name}`);
    for (const e of [...new Set(errors)].slice(0, 5)) console.log(`        ${e}`);
    if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  } finally {
    socket.close(); programs.forEach((p) => p.kill('SIGTERM'));
    await db.onApplicationShutdown?.();
  }
}
main().then(() => process.exit(), (e) => { console.error(e); process.exit(1); });
