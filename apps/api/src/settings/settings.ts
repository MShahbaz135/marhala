import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database, Tx } from '../db';

/** Everything staff can change without a developer. Price settings are apart, because they keep their history. */
export const Settings = z.object({
  maxAttempts: z.int().min(1).max(5).describe('How many times a driver may try one delivery stop before the goods go back'),
  innerRadiusM: z.int().min(50).max(10_000).describe('Geofence of a new location: the driver can scan inside it'),
  outerRadiusM: z.int().min(100).max(50_000).describe('Geofence of a new location: the truck counts as arriving inside it'),
  documentAlertDays: z.int().min(1).max(180).describe('Warn this many days before a licence or document expires'),
  supportPhone: z.string().trim().max(30),
  supportEmail: z.union([z.literal(''), z.email()]),
});
export type Settings = z.infer<typeof Settings>;
export const DEFAULTS: Settings = { maxAttempts: 2, innerRadiusM: 1000, outerRadiusM: 2000, documentAlertDays: 30, supportPhone: '', supportEmail: '' };

export async function readSettings(db: Database | Tx): Promise<Settings> {
  // Read as text: the database library would turn the saved text "920000000" into a number.
  const { rows } = await db.execute<{ key: string; value: string }>(sql`select key, value::text as value from app_settings`);
  return Settings.parse({ ...DEFAULTS, ...Object.fromEntries(rows.filter((r) => r.key in DEFAULTS).map((r) => [r.key, JSON.parse(r.value)])) });
}
