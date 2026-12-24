import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { eq, sql } from 'drizzle-orm';
import { AppModule } from '../app.module';
import type { Actor, Role } from '../common/access';
import { groupOf } from '../common/access';
import { BookingsService } from '../bookings/bookings.service';
import { config } from '../config';
import { FilesService } from '../files/files';
import { Messenger } from '../notifications/messenger';
import { OrdersService } from '../orders/orders.service';
import { hashPassword } from '../auth/tokens';
import { CARRIER_PHONE, cities, DEMO_PASSWORD, road, SHIPPER_PHONE, STAFF_PHONE, TRIPS } from '../tools/demo';
import { PingWorker, RawPing } from '../tracking/ping-worker';
import { addHistory } from './history';
import { Db } from './index';
import { CITIES, seedReference } from './reference';
import * as t from './schema';

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

/** Demo data goes through the real services, so it follows the same rules as real work. Only the start times are moved back. */
async function seed() {
  if (config.APP_ENV === 'production') throw new Error('Demo data is only for local work.');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(Db), bookings = app.get(BookingsService), orders = app.get(OrdersService), files = app.get(FilesService);
  try {
    await seedReference(db.q);
    if ((await db.q.select().from(t.users).limit(1)).length) { console.log('There are users already, so no demo data was added. Use db:reset to start again.'); return; }
    const passwordHash = await hashPassword(DEMO_PASSWORD);
    const cityId = (name: string) => CITIES.findIndex((c) => c[0] === name) + 1;
    const user = async (role: Role, fullName: string, phone: string, companyId: string | null, locale = 'en') => (await db.q.insert(t.users).values({ role, fullName, phone, companyId, locale, passwordHash, email: role === 'driver' ? null : `${role.replace('_', '.')}@example.com` }).returning())[0]!;
    const company = async (kind: 'shipper' | 'carrier', nameEn: string, nameAr: string, cr: string, status: 'approved' | 'pending' = 'approved') =>
      (await db.q.insert(t.companies).values({ kind, nameEn, nameAr, crNumber: cr, status, phone: '+966110000000', email: `${kind}${cr.slice(-2)}@example.com`, cityId: 1 }).returning())[0]!;
    const actor = (u: typeof t.users.$inferSelect, driverId: string | null = null): Actor => ({ id: u.id, role: u.role, group: groupOf(u.role), companyId: u.companyId, companyApproved: true, driverId, sessionId: '', locale: u.locale, actingFor: null, permissions: [] });

    await user('staff_admin', 'Noura Al Salem', STAFF_PHONE, null);
    const shipperCo = await company('shipper', 'Nakheel Trading', 'نخيل للتجارة', '1010100001'), carrierCo = await company('carrier', 'Rimal Transport', 'رمال للنقل', '1010100002');
    await company('carrier', 'Wadi Cargo', 'وادي للشحن', '1010100003', 'pending');
    const shipper = actor(await user('shipper_admin', 'Reem Al Shehri', SHIPPER_PHONE, shipperCo.id)), carrier = actor(await user('carrier_admin', 'Tariq Mahmoud', CARRIER_PHONE, carrierCo.id));

    // First, so that its numbers are lower than those of the trucks that drive now.
    if (process.argv.includes('--history')) await addHistory(db, { id: shipperCo.id, userId: shipper.id }, carrierCo.id);

    const rates: [string, string, number][] = [['Riyadh', 'Jeddah', 2400], ['Riyadh', 'Dammam', 1150], ['Jeddah', 'Madinah', 1100], ['Buraydah', 'Madinah', 1450], ['Riyadh', 'Buraydah', 950], ['Jeddah', 'Jazan', 1900], ['Dammam', 'Riyadh', 1100], ['Taif', 'Abha', 1300], ['Taif', 'Jazan', 1650], ['Riyadh', 'Jubail', 1300], ['Riyadh', 'Hail', 1500], ['Riyadh', 'Tabuk', 2900]];
    await db.q.insert(t.deliveryRates).values(rates.map(([a, b, sar]) => ({ fromCityId: cityId(a), toCityId: cityId(b), amountHalalas: sar * 100 })));
    const goods: Record<string, [string, string, number]> = {
      'PMP-240': ['Water pump 240 V', 'مضخة مياه 240 فولت', 48500], 'VLV-080': ['Valve 80 mm', 'صمام 80 مم', 7250], 'TIL-060': ['Floor tiles 60 × 60', 'بلاط أرضيات 60 × 60', 11900], 'DAT-005': ['Ajwa dates 5 kg', 'تمر عجوة 5 كجم', 18000],
      'VEG-010': ['Mixed vegetables 10 kg', 'خضار مشكلة 10 كجم', 4200], 'DSK-140': ['Desk 140 cm', 'مكتب 140 سم', 62000], 'CHR-010': ['Office chair', 'كرسي مكتب', 31000], 'CEM-050': ['Cement 50 kg', 'أسمنت 50 كجم', 1650], 'PRT-300': ['Conveyor parts', 'قطع سير ناقل', 90500], 'WTR-024': ['Water, 24 bottles', 'مياه، 24 عبوة', 1450],
    };
    const products = await db.q.insert(t.products).values(Object.entries(goods).map(([sku, [nameEn, nameAr, unitPriceHalalas]]) => ({ companyId: shipperCo.id, sku, nameEn, nameAr, unitPriceHalalas }))).returning();
    const place = new Map<string, string>();
    for (const [name] of CITIES) {
      const [, , lat, lng] = CITIES[cityId(name) - 1]!;
      const [l] = await db.q.insert(t.locations).values({ companyId: shipperCo.id, name: `${name} ${name === 'Riyadh' || name === 'Dammam' ? 'warehouse' : 'branch'}`, address: `Industrial City, ${name}`, cityId: cityId(name), lat, lng, contactName: 'Warehouse office', contactPhone: '+966555000111' }).returning();
      place.set(name, l!.id);
    }

    const worker = new PingWorker(db, new Messenger());
    for (const [i, trip] of TRIPS.entries()) {
      const phone = `+9665100000${String(i + 1).padStart(2, '0')}`;
      const u = await user('driver', trip.driver[0], phone, carrierCo.id, i % 2 ? 'ar' : 'en');
      const [d] = await db.q.insert(t.drivers).values({ companyId: carrierCo.id, userId: u.id, fullName: trip.driver[0], phone, nationalId: String(1_050_000_000 + i), licenseNumber: `SA-${7000 + i}`, licenseExpiresOn: '2029-06-30' }).returning();
      const [v] = await db.q.insert(t.vehicles).values({ companyId: carrierCo.id, plate: trip.plate, type: trip.type, capacityKg: 24_000, registrationExpiresOn: '2028-12-31' }).returning();
      const driver = actor(u, d!.id);
      const way = road(cities(trip)), KMH = 84, driven = way.length * trip.progress;
      const hoursDriven = (way.length * trip.progress) / KMH + (trip.silentMinutes ?? 0) / 60;

      const b = await bookings.create(shipper, {
        stops: trip.stops.map(([kind, city]) => ({ kind, locationId: place.get(city)!, ...(kind === 'delivery' && { receiverName: 'Receiving desk', receiverPhone: '+966555000222' }) })),
        vehicleType: trip.type, vehicleCount: 1, goodsDescription: trip.goods, weightKg: 9000, isUrgent: i === 2, pickupAt: inHours(2), closesAt: inHours(1), visibility: 'all', carrierIds: [], groupIds: [],
        items: trip.items.map(([sku, quantity], n) => {
          const of = (kind: string) => trip.stops.flatMap((x, s) => x[0] === kind ? [s + 1] : []);
          return { vehicleNo: 1, productId: products.find((p) => p.sku === sku)!.id, quantity, pickup: of('pickup')[n % of('pickup').length], delivery: of('delivery')[n % of('delivery').length] };
        }),
      });
      const id = b.orders[0]!.id;
      await bookings.accept(carrier, b.id);
      await orders.assign(carrier, id, d!.id, v!.id);
      const before = await orders.accept(driver, id);
      await db.q.update(t.bookings).set({ pickupAt: new Date(inHours(-hoursDriven - 1)) }).where(eq(t.bookings.id, b.id));

      // Every stop behind the truck is served, with its photo and signature. The first truck that has not left yet is still loading.
      for (const [n, stop] of before.stops.entries()) {
        const at = way.stopAt[n]!, hoursAgo = hoursDriven - at / KMH, here = way.point(at), leftIt = trip.progress > 0 && at < driven;
        if (!leftIt && n > 0) break;
        const mine = before.packages.filter((p) => (stop.kind === 'pickup' ? p.pickupStopId : p.stopId) === stop.id).slice(0, leftIt ? undefined : 3);
        await orders.scan(driver, id, mine.map((p) => ({ clientKey: crypto.randomUUID(), code: p.code, stage: stop.kind, method: 'camera', lat: here.lat, lng: here.lng, scannedAt: inHours(-hoursAgo - 0.4) })));
        const photo = async () => (await files.save(driver, PIXEL)).id;
        if (leftIt) await orders.completeStop(driver, stop.id, { photoIds: [await photo()], ...(stop.kind === 'delivery' && { signatureId: await photo(), receivedBy: 'Receiving desk' }), lat: here.lat, lng: here.lng, completedAt: inHours(-hoursAgo) });
      }
      await db.q.execute(sql`update orders set accepted_at = ${inHours(-hoursDriven - 1.2)} where id = ${id}`);
      await db.q.execute(sql`update order_events set occurred_at = now() - make_interval(secs => ${hoursDriven * 3600}) - case type when 'driver_accepted' then interval '70 minutes' when 'assigned' then interval '95 minutes' when 'carrier_accepted' then interval '3 hours' else interval '5 hours' end where order_id = ${id} and type in ('created', 'carrier_accepted', 'assigned', 'driver_accepted')`);

      const pings: RawPing[] = [];
      const ping = (hoursAgo: number, distance: number, speed: number) => { const p = way.point(distance); pings.push({ lat: p.lat, lng: p.lng, heading: Math.round(p.heading) % 360, speedKmh: speed, accuracyM: 8, recordedAt: inHours(-hoursAgo) }); };
      for (let m = 60; m > 0; m -= 10) ping(hoursDriven + m / 60, 0, 0);
      const silent = (trip.silentMinutes ?? 0) / 60;
      for (let h = hoursDriven; h > silent; h -= 1 / 30) ping(h, (hoursDriven - h) * KMH, 78 + ((pings.length * 7) % 13));
      if (!silent) ping(0.003, way.length * trip.progress, trip.progress ? 86 : 0);
      for (let n = 0; n < pings.length; n += 400) await worker.save([{ orderId: id, pings: pings.slice(n, n + 400) }]);
    }
    // Something to browse, and something that waits for a price.
    for (const [from, to] of [['Riyadh', 'Jeddah'], ['Riyadh', 'Dammam'], ['Tabuk', 'Hail']] as const) await bookings.create(shipper, {
      stops: [{ kind: 'pickup', locationId: place.get(from)! }, { kind: 'delivery', locationId: place.get(to)!, receiverName: 'Receiving desk', receiverPhone: '+966555000222' }], groupIds: [], vehicleType: 'flatbed', vehicleCount: 1, goodsDescription: 'Steel pipes', weightKg: 14_000, isUrgent: false,
      pickupAt: inHours(48), closesAt: inHours(30), deliverBy: inHours(72), visibility: 'all', carrierIds: [], items: [] });
    await db.q.delete(t.outbox);
    console.log(`Demo data is ready. Password for everyone: ${DEMO_PASSWORD}\n  Staff    ${STAFF_PHONE}\n  Shipper  ${SHIPPER_PHONE}\n  Carrier  ${CARRIER_PHONE}\n  Drivers  +966510000001 to +96651000000${TRIPS.length}`);
  } finally { await app.close(); }
}
seed().catch((e) => { console.error(e); process.exit(1); });
