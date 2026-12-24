import type { Db } from './index';
import { CITIES } from './reference';
import * as t from './schema';

const DAY = 86_400_000;
/** Numbers that look like chance but are the same on every run. */
function chance(seed: number) { let a = seed; return () => { a = (a * 1_103_515_245 + 12_345) % 2_147_483_648; return a / 2_147_483_648; }; }
const EN = ['Waha', 'Sahil', 'Badr', 'Noor', 'Rawabi', 'Safa', 'Marjan', 'Yamama', 'Diyar', 'Tuwaiq', 'Fanar', 'Ruwad'], AR = ['الواحة', 'الساحل', 'البدر', 'النور', 'الروابي', 'الصفا', 'المرجان', 'اليمامة', 'الديار', 'طويق', 'الفنار', 'الرواد'];
const KINDS = { shipper: [['Foods', 'للأغذية'], ['Trading', 'للتجارة'], ['Tiles', 'للبلاط'], ['Furniture', 'للأثاث'], ['Medical', 'الطبية']], carrier: [['Transport', 'للنقل'], ['Cargo', 'للشحن'], ['Trucks', 'للشاحنات'], ['Logistics', 'اللوجستية']] } as const;
const ROUTES = [['Riyadh', 'Jeddah', 2400], ['Riyadh', 'Dammam', 1150], ['Jeddah', 'Madinah', 1100], ['Dammam', 'Riyadh', 1100], ['Riyadh', 'Buraydah', 950], ['Jeddah', 'Jazan', 1900]] as const;

/** One invented year before today, so that the graphs of the first screen have something to show. Only with `pnpm db:reset --history`. Finished work has no packages, papers or GPS points. */
export async function addHistory(db: Db, shipper: { id: string; userId: string }, carrierId: string) {
  const next = chance(7), pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
  /** A day in the last year. More of them are near today, because the platform grows. */
  const ago = () => Math.floor(365 * next() ** 1.6) + 0.2 + next() * 0.6, before = (days: number) => new Date(Date.now() - days * DAY);
  const make = async (kind: 'shipper' | 'carrier', count: number) => db.q.insert(t.companies).values(Array.from({ length: count }, (_, n) => {
    const [en, ar] = KINDS[kind][Math.floor(n / EN.length) % KINDS[kind].length]!, who = n % EN.length, waits = n % 23 === 0, createdAt = before(waits ? n / 20 + 0.1 : ago());
    return { kind, nameEn: `${EN[who]} ${en}`, nameAr: `${AR[who]} ${ar}`, crNumber: `${kind === 'shipper' ? 20 : 30}${String(n).padStart(8, '0')}`, status: waits ? 'pending' as const : 'approved' as const, phone: '+966110000000', email: `${kind}${n}@example.com`, cityId: 1 + (n % CITIES.length), createdAt };
  })).returning();
  const shippers = (await make('shipper', 58)).filter((c) => c.status === 'approved'), carriers = (await make('carrier', 46)).filter((c) => c.status === 'approved');

  const days = Array.from({ length: 520 }, ago).sort((a, b) => b - a), city = (name: string) => CITIES.findIndex((c) => c[0] === name) + 1;
  const made = await db.q.insert(t.bookings).values(days.map((d, n) => {
    const createdAt = before(d), taken = next() < 0.88, pay = ROUTES[n % 11 % ROUTES.length]![2] * 100, margin = Math.round(pay * 0.1), vat = Math.round((pay + margin) * 0.15);
    return { shipperId: n % 5 < 3 ? shipper.id : pick(shippers).id, createdBy: shipper.userId, status: !taken ? 'cancelled' as const : d > 2 ? 'completed' as const : 'accepted' as const, vehicleType: 'flatbed' as const, vehicleCount: 1, goodsDescription: 'Mixed goods', weightKg: 9000, createdAt,
      pickupAt: before(d - 1), closesAt: before(d - 0.5), carrierHalalas: pay, marginHalalas: margin, vatHalalas: vat, totalHalalas: pay + margin + vat, ...(taken ? { carrierId: next() < 0.45 ? carrierId : pick(carriers.slice(0, 6)).id, acceptedAt: before(d - 0.1) } : { cancelledAt: before(d - 0.6), cancelReason: 'Not needed' }) };
  })).returning();
  const stops = made.map((_, n) => ROUTES[n % 11 % ROUTES.length]!.slice(0, 2).map((name, i) => {
    const [, , lat, lng] = CITIES[city(name as string) - 1]!;
    return { seq: i + 1, kind: i ? 'delivery' as const : 'pickup' as const, name: `${name} ${i ? 'branch' : 'warehouse'}`, address: `Industrial City, ${name}`, cityId: city(name as string), lat, lng, innerRadiusM: 1000, outerRadiusM: 5000 };
  }));
  await db.q.insert(t.bookingStops).values(made.flatMap((b, n) => stops[n]!.map((s) => ({ ...s, bookingId: b.id }))));
  const orders = await db.q.insert(t.orders).values(made.map((b) => ({ bookingId: b.id, vehicleNo: 1, shipperId: b.shipperId, carrierId: b.carrierId, createdAt: b.createdAt,
    status: b.status === 'completed' ? 'delivered' as const : b.status === 'cancelled' ? 'cancelled' as const : 'created' as const, acceptedAt: b.status === 'completed' ? b.acceptedAt : null, completedAt: b.status === 'completed' ? new Date(b.createdAt.getTime() + 1.6 * DAY) : b.cancelledAt }))).returning();
  await db.q.insert(t.orderStops).values(orders.flatMap((o, n) => stops[n]!.map((s, i) => ({ ...s, orderId: o.id, status: o.status === 'delivered' ? 'completed' as const : 'pending' as const, completedAt: o.status === 'delivered' ? new Date(o.completedAt!.getTime() - (1 - i) * DAY * 0.4) : null }))));
}
