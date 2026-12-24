import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Database, Tx } from '../db';
import { notifications, users } from '../db/schema';

/** Every kind of message behind the bell. The text lives in the apps, in both languages, so only the type and the values are saved. */
export const NOTIFICATIONS = [
  'company_waiting', 'company_approved', 'company_rejected',
  'booking_needs_price', 'booking_priced', 'booking_accepted', 'booking_cancelled',
  'order_assigned', 'driver_declined', 'trip_started', 'stop_done', 'stop_failed', 'order_finished', 'return_created', 'return_priced',
  'document_expiring',
] as const;
export type NotificationType = (typeof NOTIFICATIONS)[number];
type Who = { companyId: string } | { userId: string } | { staff: true };
type What = { type: NotificationType; entity?: 'booking' | 'order' | 'company' | 'driver' | 'vehicle'; entityId?: string; data?: Record<string, unknown> };

/** Drivers do not get their company's messages, only the ones sent to them by `userId`. */
export async function notify(db: Database | Tx, who: Who, what: What) {
  const where = 'userId' in who ? eq(users.id, who.userId)
    : 'companyId' in who ? and(eq(users.companyId, who.companyId), sql`${users.role} <> 'driver'`)
    : inArray(users.role, ['staff_admin', 'staff_agent']);
  const people = await db.select({ id: users.id }).from(users).where(and(where, eq(users.isActive, true)));
  if (people.length) await db.insert(notifications).values(people.map((p) => ({ userId: p.id, type: what.type, entity: what.entity, entityId: what.entityId, data: what.data ?? {} })));
}
