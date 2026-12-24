import { sql } from 'drizzle-orm';
import type { Database } from './index';
import { cities, exceptionReasons, priceSettings } from './schema';

/** Data that every copy of the system needs. Safe to run again. */
export const CITIES = [
  ['Riyadh', 'الرياض', 24.7136, 46.6753], ['Jeddah', 'جدة', 21.4858, 39.1925], ['Makkah', 'مكة المكرمة', 21.3891, 39.8579], ['Madinah', 'المدينة المنورة', 24.5247, 39.5692],
  ['Dammam', 'الدمام', 26.4207, 50.0888], ['Al Khobar', 'الخبر', 26.2172, 50.1971], ['Jubail', 'الجبيل', 27.0046, 49.646], ['Al Hofuf', 'الهفوف', 25.3647, 49.5865],
  ['Buraydah', 'بريدة', 26.326, 43.975], ['Hail', 'حائل', 27.5114, 41.7208], ['Tabuk', 'تبوك', 28.3838, 36.555], ['Yanbu', 'ينبع', 24.0895, 38.0618],
  ['Taif', 'الطائف', 21.2703, 40.4158], ['Abha', 'أبها', 18.2164, 42.5053], ['Jazan', 'جازان', 16.8892, 42.5511], ['Najran', 'نجران', 17.4933, 44.1277],
] as const;

export async function seedReference(db: Database) {
  await db.insert(cities).values(CITIES.map(([nameEn, nameAr, lat, lng], i) => ({ id: i + 1, nameEn, nameAr, lat, lng }))).onConflictDoNothing();
  await db.execute(sql`select setval('cities_id_seq', (select max(id) from cities))`);
  const reason = (code: string, stage: 'pickup' | 'delivery' | 'stop', nameEn: string, nameAr: string, resultStatus: string, requiresPhoto: boolean, requiresNote: boolean, goesBack: boolean, isFinal = false) => ({ code, stage, nameEn, nameAr, resultStatus, requiresPhoto, requiresNote, goesBack, isFinal });
  await db.insert(exceptionReasons).values([
    reason('PU_NOT_READY', 'pickup', 'Not ready at warehouse', 'غير جاهز في المستودع', 'not_loaded', false, false, false),
    reason('PU_DAMAGED', 'pickup', 'Damaged at warehouse', 'تالف في المستودع', 'not_loaded', true, false, false),
    reason('PU_NOT_FOUND', 'pickup', 'Not found at warehouse', 'غير موجود في المستودع', 'not_loaded', false, false, false),
    reason('DL_DAMAGED', 'delivery', 'Damaged in transit', 'تلف أثناء النقل', 'damaged', true, false, true),
    reason('DL_REFUSED', 'delivery', 'Refused by customer', 'رفضه العميل', 'refused', false, true, true),
    reason('DL_WRONG_ITEM', 'delivery', 'Wrong item in package', 'صنف خاطئ في الطرد', 'wrong_item', true, true, true),
    reason('DL_MISSING', 'delivery', 'Missing, not on truck', 'مفقود، ليس في الشاحنة', 'missing', false, false, false),
    // Stage "stop": the whole stop failed. A final reason allows no second attempt.
    reason('ST_CLOSED', 'stop', 'Place is closed', 'المكان مغلق', 'undelivered', true, false, true),
    reason('ST_NO_ANSWER', 'stop', 'Receiver does not answer', 'المستلم لا يرد', 'undelivered', false, false, true),
    reason('ST_NO_ACCESS', 'stop', 'Truck cannot enter', 'لا يمكن دخول الشاحنة', 'undelivered', true, false, true),
    reason('ST_WRONG_ADDRESS', 'stop', 'Address is wrong', 'العنوان غير صحيح', 'undelivered', false, true, true, true),
    reason('ST_REFUSED', 'stop', 'Receiver refuses everything', 'المستلم يرفض كل الشحنة', 'undelivered', false, true, true, true),
  ]).onConflictDoNothing();
  const existing = await db.select().from(priceSettings).limit(1);
  if (!existing.length) await db.insert(priceSettings).values({ marginBps: 1000, vatBps: 1500 });
}
