import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { todayInRiyadh } from '../src/common/numbers';
import * as t from '../src/db/schema';
import { bucketsOf } from '../src/reports/graphs';
import { csvCell } from '../src/reports/reports';
import { startApp, World } from './helpers';

let w: World;
let m: Awaited<ReturnType<World['market']>>;
let staff: Awaited<ReturnType<World['staff']>>;
let bookingId: string;
beforeAll(async () => {
  w = await startApp();
  m = await w.market();
  staff = await w.staff();
  await w.db.q.update(t.locations).set({ name: '=مستودع الرياض' }).where(eq(t.locations.id, m.from.id));
  const booking = await m.book({ vehicleCount: 3 });
  bookingId = booking.id;
  await m.carrier.api('post', `/bookings/${bookingId}/accept`, undefined, 200);
  // Amounts that do not divide by three.
  await w.db.q.update(t.bookings).set({ carrierHalalas: 100_001, marginHalalas: 10_001, vatHalalas: 16_502, totalHalalas: 126_504 }).where(eq(t.bookings.id, bookingId));
});
afterAll(() => w.stop());

type Who = { api: Awaited<ReturnType<World['staff']>>['api'] };
type Row = { number: string; price: Record<string, number | null> };
const rows = async (who: Who, query = '') => (await who.api('get', `/reports/orders${query}`)).body.items as Row[];
const csv = async (who: { token: string }) => w.http.get('/v1/reports/orders.csv').set('Authorization', `Bearer ${who.token}`);
const total = (list: Row[], key: string) => list.reduce((a, r) => a + r.price[key]!, 0);

describe('reports', () => {
  it('divides the money exactly and shows each reader only their part', async () => {
    const all = await rows(staff);
    expect(all).toHaveLength(3);
    expect([total(all, 'carrierHalalas'), total(all, 'marginHalalas'), total(all, 'freightHalalas'), total(all, 'vatHalalas'), total(all, 'totalHalalas')]).toEqual([100_001, 10_001, 110_002, 16_502, 126_504]);
    expect(all[2]!.price).toEqual({ carrierHalalas: 33_335, marginHalalas: 3_335, freightHalalas: 36_670, vatHalalas: 5_502, totalHalalas: 42_172 }); // vehicle 1
    expect((await rows(m.carrier))[0]!.price).toEqual({ carrierHalalas: 33_333, marginHalalas: null, freightHalalas: null, vatHalalas: null, totalHalalas: null });
    expect((await rows(m.shipper))[0]!.price).toEqual({ carrierHalalas: null, marginHalalas: null, freightHalalas: 36_666, vatHalalas: 5_500, totalHalalas: 42_166 });
    expect(all[0]).toMatchObject({ from: '=مستودع الرياض', stops: 2, kind: 'delivery', packages: 1, delivered: 0, driver: null, carrier: { nameAr: m.carrier.company.nameAr } });
  });

  it('pages, filters by day, company and status, and keeps companies apart', async () => {
    const first = (await staff.api('get', '/reports/orders?limit=2')).body;
    expect(first.items).toHaveLength(2);
    expect((await staff.api('get', `/reports/orders?limit=2&cursor=${first.nextCursor}`)).body.items).toHaveLength(1);
    const today = todayInRiyadh();
    expect(await rows(staff, `?from=${today}&to=${today}&companyId=${m.carrier.company.id}&status=created`)).toHaveLength(3);
    expect(await rows(staff, '?status=delivered')).toEqual([]);
    expect(await rows(staff, '?from=2020-01-01&to=2020-02-01')).toEqual([]);
    await staff.api('get', '/reports/orders?from=2024-01-01&to=2024-12-31'); // 366 days
    await staff.api('get', '/reports/orders?from=2024-01-01&to=2025-01-01', undefined, 400);
    await staff.api('get', '/reports/summary?from=2024-02-01&to=2024-01-01', undefined, 400);
    const other = await w.company('shipper'), otherCarrier = await w.company('carrier');
    expect(await rows(other)).toEqual([]);
    expect(await rows(other, `?companyId=${m.shipper.company.id}`)).toEqual([]);
    expect(await rows(otherCarrier, `?companyId=${m.carrier.company.id}`)).toEqual([]);
    await m.man.api('get', '/reports/orders', undefined, 403);
  });

  it('needs the reports permission for staff', async () => {
    const agent = await w.staff('staff_agent');
    await w.db.q.update(t.users).set({ permissions: ['dashboard:read'] }).where(eq(t.users.id, agent.user.id));
    for (const path of ['/reports/orders', '/reports/orders.csv', '/reports/summary']) await agent.api('get', path, undefined, 403);
    await agent.api('get', '/dashboard');
  });

  it('makes a CSV that Excel opens safely', async () => {
    const res = await csv(m.carrier);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text.startsWith('\uFEFFnumber,booking,')).toBe(true);
    const lines = res.text.trim().split('\r\n');
    expect(lines).toHaveLength(4);
    expect(lines[0]!.endsWith('delivered,carrierSar')).toBe(true);
    expect(lines[1]).toContain(",'=مستودع الرياض,");
    expect(lines[1]!.endsWith(',333.33')).toBe(true);
    expect((await csv(m.shipper)).text.split('\r\n')[0]!.endsWith('delivered,freightSar,vatSar,totalSar')).toBe(true);
    expect((await csv(staff)).text.split('\r\n')[0]!.endsWith('carrierSar,marginSar,freightSar,vatSar,totalSar')).toBe(true);
    expect(['+1', '-1', '@a', 'a=b', 'a,"b"'].map(csvCell)).toEqual(["'+1", "'-1", "'@a", 'a=b', '"a,""b"""']);
  });

  it('adds up a summary', async () => {
    const { body } = await staff.api('get', '/reports/summary');
    expect(body).toMatchObject({
      orders: { total: 3, byStatus: { created: 3, delivered: 0 } }, packages: { delivered: 0, returned: 0, missing: 0 }, drivers: 0,
      money: { carrierHalalas: 100_001, totalHalalas: 126_504 }, topRoutes: [{ from: { nameEn: 'Riyadh' }, to: { nameEn: 'Jeddah' }, orders: 3 }],
    });
    expect((await m.carrier.api('get', '/reports/summary')).body.money).toMatchObject({ carrierHalalas: 100_001, marginHalalas: null, totalHalalas: null });
  });
});

describe('dashboard', () => {
  it('counts for each group and only its own', async () => {
    await m.book(); // stays open
    const shipper = (await m.shipper.api('get', '/dashboard')).body;
    expect(shipper.counts).toEqual({ bookingsOpen: 1, bookingsNeedPrice: 0, tripsActive: 0, deliveredThisMonth: 0, returnsThisMonth: 0 });
    expect(shipper.week).toHaveLength(14);
    expect(shipper.week[13]).toEqual({ date: todayInRiyadh(), orders: 4 });
    expect(shipper.recent).toHaveLength(4);
    expect(shipper.recent.map((r: { from: string }) => r.from)).toContain('=مستودع الرياض');
    expect((await m.carrier.api('get', '/dashboard')).body.counts).toEqual({ bookingsToBrowse: 1, ordersWithoutDriver: 3, tripsActive: 0, deliveredThisMonth: 0, driversFree: 1, documentsExpiring: 0 });
    expect((await staff.api('get', '/dashboard')).body.counts).toEqual({ companiesWaiting: 0, bookingsNeedPrice: 0, ordersWithoutDriver: 3, tripsActive: 0, deliveredThisMonth: 0, returnsThisMonth: 0 });
    const other = await w.company('carrier');
    const theirs = (await other.api('get', '/dashboard')).body;
    expect([theirs.recent, theirs.counts.ordersWithoutDriver]).toEqual([[], 0]);
    await m.man.api('get', '/dashboard', undefined, 403);
  });
});

describe('finished, returned and cancelled orders', () => {
  it('counts deliveries and returns, and takes a return\'s own money', async () => {
    const shop = await w.market();
    const { orderId, booking } = await shop.trip('driver_accepted');
    await w.db.q.update(t.orders).set({ status: 'partly_delivered', completedAt: new Date() }).where(eq(t.orders.id, orderId));
    await w.db.q.update(t.packages).set({ deliveryStatus: 'delivered' }).where(eq(t.packages.orderId, orderId));
    const [one] = await w.db.q.select().from(t.packages).where(eq(t.packages.orderId, orderId)).limit(1);
    await w.db.q.update(t.packages).set({ deliveryStatus: 'missing' }).where(eq(t.packages.id, one!.id));

    const [first] = await w.db.q.select().from(t.orders).where(eq(t.orders.id, orderId));
    const [back] = await w.db.q.insert(t.orders).values({ bookingId: booking.id, kind: 'return', parentId: orderId, vehicleNo: 1, shipperId: first!.shipperId, carrierId: first!.carrierId,
      returnCarrierHalalas: 1000, returnMarginHalalas: 100, returnVatHalalas: 165, returnTotalHalalas: 1265 }).returning();
    const stops = await w.db.q.select().from(t.orderStops).where(eq(t.orderStops.orderId, orderId));
    const copies = await w.db.q.insert(t.orderStops).values(stops.map(({ id: _, ...s }) => ({ ...s, orderId: back!.id }))).returning();
    await w.db.q.insert(t.packages).values({ orderId: back!.id, stopId: copies[1]!.id, pickupStopId: copies[0]!.id, pieceNo: 1, code: 'RETURN.001', sku: 'S', nameEn: 'Pump', nameAr: 'مضخة' });

    const list = await rows(shop.shipper) as (Row & { kind: string; delivered: number })[];
    expect(list.map((r) => [r.kind, r.price.totalHalalas! > 0, r.delivered])).toEqual([['return', true, 0], ['delivery', true, 2]]);
    expect(list[0]!.price).toMatchObject({ freightHalalas: 1100, totalHalalas: 1265, carrierHalalas: null });
    const { body } = await shop.shipper.api('get', '/reports/summary');
    expect(body).toMatchObject({ packages: { delivered: 2, returned: 1, missing: 1 }, drivers: 1, topRoutes: [{ orders: 1 }] });
    expect(body.money.totalHalalas).toBe(booking.price.totalHalalas + 1265);
    expect((await shop.shipper.api('get', '/dashboard')).body.counts).toMatchObject({ deliveredThisMonth: 1, returnsThisMonth: 1 });
    expect((await shop.carrier.api('get', '/dashboard')).body.counts.deliveredThisMonth).toBe(1);
  });

  it('shows no money for a cancelled booking', async () => {
    const shop = await w.market();
    const booking = await shop.book();
    await shop.shipper.api('post', `/bookings/${booking.id}/cancel`, { reason: 'Not needed' }, 200);
    expect((await rows(shop.shipper))[0]!.price.totalHalalas).toBeNull();
    expect((await shop.shipper.api('get', '/reports/summary')).body).toMatchObject({ money: { totalHalalas: 0 }, topRoutes: [], orders: { byStatus: { cancelled: 1 } } });
  });
});

describe('the graphs of the dashboard', () => {
  const days = (n: number) => new Date(Date.now() - n * 86_400_000);
  type Graphs = { starts: string[]; series: Record<string, { now: number[]; before: number }>; now: Record<string, number>; share: { now: object; before: object }; top: { value: number }[]; waiting: { id: string; number: string | null; carrierHalalas: number | null }[]; trucks: Record<string, number> };
  const graphs = async (who: Who, period = 'days') => (await who.api('get', `/dashboard/graphs?period=${period}`)).body as Graphs;
  const sum = (s: { now: number[] }) => s.now.reduce((a, b) => a + b, 0);

  it('cuts the time into 7 days, 8 weeks and 12 months that end today', () => {
    expect(bucketsOf('days', '2026-03-02').starts).toEqual(['2026-02-24', '2026-02-25', '2026-02-26', '2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
    const weeks = bucketsOf('weeks', '2026-03-02').starts;
    expect([weeks.length, weeks[0], weeks.at(-1)]).toEqual([8, '2026-01-06', '2026-02-24']); // the last week is 24 February to 2 March
    const months = bucketsOf('months', '2026-03-31').starts;
    expect([months.length, months[0], months.at(-1)]).toEqual([12, '2025-04-01', '2026-03-01']);
  });

  it('shows a shipper who accepted, and what still waits', async () => {
    const shop = await w.market();
    const first = await shop.book(), old = await shop.book(), last = await shop.book({ vehicleCount: 3 }), open = await shop.book();
    for (const b of [first, old, last]) await shop.carrier.api('post', `/bookings/${b.id}/accept`, undefined, 200);
    await w.db.q.update(t.bookings).set({ createdAt: days(10), acceptedAt: days(9) }).where(eq(t.bookings.id, old.id)); // before the 7 days
    await w.db.q.update(t.bookings).set({ createdAt: days(2), acceptedAt: days(1) }).where(eq(t.bookings.id, first.id));
    const g = await graphs(shop.shipper);
    expect(g.starts.at(-1)).toBe(todayInRiyadh());
    expect(g.series.booked).toEqual({ now: [0, 0, 0, 0, 1, 0, 2], before: 1 });
    expect(g.series.accepted).toEqual({ now: [0, 0, 0, 0, 0, 1, 1], before: 1 });
    expect(g.share).toEqual({ now: { part: 2, whole: 3 }, before: { part: 1, whole: 1 } });
    expect(g.top).toEqual([{ from: null, to: null, company: { nameEn: shop.carrier.company.nameEn, nameAr: shop.carrier.company.nameAr }, value: 2 }]);
    expect(g.now.closeToday! + g.now.closeLater!).toBe(1);
    expect(g.waiting).toMatchObject([{ id: open.id, number: open.number, from: { nameEn: 'Riyadh' }, to: { nameEn: 'Jeddah' }, carrierHalalas: null }]); // the carrier's pay is not for the shipper
    expect(g.trucks).toMatchObject({ waiting: 5, in_transit: 0 });
    for (const period of ['weeks', 'months']) expect([period, sum((await graphs(shop.shipper, period)).series.booked!)]).toEqual([period, 4]);
    await shop.shipper.api('get', '/dashboard/graphs?period=years', undefined, 400);
    await shop.man.api('get', '/dashboard/graphs', undefined, 403);
  });

  it('shows a carrier only the work it may see, and its own income', async () => {
    const shop = await w.market(), other = await w.company('carrier');
    const mine = await shop.book({ vehicleCount: 3 });
    await shop.carrier.api('post', `/bookings/${mine.id}/accept`, undefined, 200);
    await w.db.q.update(t.bookings).set({ carrierHalalas: 100_001 }).where(eq(t.bookings.id, mine.id));
    const [one, two] = await w.db.q.select().from(t.orders).where(eq(t.orders.bookingId, mine.id)).orderBy(t.orders.vehicleNo);
    await w.db.q.update(t.orders).set({ status: 'delivered', completedAt: new Date() }).where(eq(t.orders.id, one!.id));
    await w.db.q.update(t.orders).set({ status: 'cancelled', completedAt: new Date() }).where(eq(t.orders.id, two!.id));
    const before = await graphs(other), secret = await shop.book({ visibility: 'chosen', carrierIds: [shop.carrier.company.id] });
    const g = await graphs(shop.carrier), theirs = await graphs(other);
    expect(sum(g.series.income!)).toBe(33_335); // the first of three vehicles takes the remainder
    expect([sum(g.series.accepted!), g.now.driversFree, g.now.driversDriving, g.trucks.waiting]).toEqual([1, 1, 0, 1]);
    expect(g.waiting.find((b) => b.id === secret.id)?.carrierHalalas).toBeGreaterThan(0);
    expect(theirs.waiting.map((b) => b.id)).not.toContain(secret.id);
    expect([theirs.series.offered, theirs.share.now, theirs.now.closeToday! + theirs.now.closeLater!]).toEqual([before.series.offered, before.share.now, before.now.closeToday! + before.now.closeLater!]);
    expect(sum(g.series.offered!)).toBe(sum(theirs.series.offered!) + 1);
    expect([sum(theirs.series.income!), sum(theirs.series.accepted!), theirs.trucks.waiting]).toEqual([0, 0, 0]);
  });

  it('shows staff the new companies and who waits for approval', async () => {
    const before = await graphs(staff);
    const [late] = await w.db.q.insert(t.companies).values({ kind: 'carrier', nameEn: 'Slow Trucks', nameAr: 'شاحنات بطيئة', crNumber: '4040404040', phone: '+966110000000', email: 'slow@example.com', createdAt: days(400) }).returning();
    await w.db.q.insert(t.companies).values({ kind: 'shipper', nameEn: 'New Shop', nameAr: 'متجر جديد', crNumber: '4040404041', phone: '+966110000000', email: 'new@example.com' });
    const g = await graphs(staff);
    expect([sum(g.series.shippers!) - sum(before.series.shippers!), sum(g.series.carriers!) - sum(before.series.carriers!)]).toEqual([1, 0]);
    expect([g.now.shippersWaiting! - before.now.shippersWaiting!, g.now.carriersWaiting! - before.now.carriersWaiting!]).toEqual([1, 1]);
    expect(g.waiting[0]).toMatchObject({ id: late!.id, company: { nameEn: 'Slow Trucks', kind: 'carrier' }, number: null });
    expect((await graphs(staff, 'months')).series.carriers!.before).toBeGreaterThanOrEqual(1);
    expect(g.top[0]).toMatchObject({ from: { nameEn: 'Riyadh' }, to: { nameEn: 'Jeddah' } });
  });
});
