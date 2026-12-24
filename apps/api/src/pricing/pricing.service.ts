import { Injectable } from '@nestjs/common';
import { desc, sql } from 'drizzle-orm';
import { AppError } from '../common/errors';
import { Database, Db, Tx } from '../db';
import { cities, deliveryRates, priceSettings } from '../db/schema';
import { logActivity } from '../notifications/messenger';
import { calculatePrice, Price } from './price';

@Injectable()
export class PricingService {
  constructor(private db: Db) {}

  async settings(db: Database | Tx = this.db.q) {
    const [row] = await db.select().from(priceSettings).orderBy(desc(priceSettings.id)).limit(1);
    if (!row) throw new Error('Price settings are missing. Run the database seed.');
    return row;
  }

  async saveSettings(actorId: string, values: { marginBps: number; vatBps: number; extraStopHalalas: number }) {
    return this.db.tx(async (tx) => {
      const [row] = await tx.insert(priceSettings).values({ ...values, createdBy: actorId }).returning();
      await logActivity(tx, actorId, 'price_settings_changed', 'price_settings', String(row!.id), values);
      return row!;
    });
  }

  /** The newest rate for a city pair. The reverse direction needs its own rate. */
  async rate(fromCityId: number, toCityId: number, db: Database | Tx = this.db.q): Promise<number | null> {
    const { rows } = await db.execute<{ amount: number }>(sql`
      select amount_halalas as amount from delivery_rates where from_city_id = ${fromCityId} and to_city_id = ${toCityId} order by id desc limit 1`);
    return rows[0]?.amount ?? null;
  }

  async listRates() {
    const { rows } = await this.db.q.execute<{ fromCityId: number; toCityId: number; amountHalalas: number; changedAt: string }>(sql`
      select distinct on (from_city_id, to_city_id) from_city_id as "fromCityId", to_city_id as "toCityId", amount_halalas as "amountHalalas", created_at as "changedAt"
      from delivery_rates order by from_city_id, to_city_id, id desc`);
    return rows.map((r) => ({ ...r, changedAt: new Date(r.changedAt) }));
  }

  async saveRate(actorId: string, r: { fromCityId: number; toCityId: number; amountHalalas: number }) {
    return this.db.tx(async (tx) => {
      const found = await tx.select({ id: cities.id }).from(cities).where(sql`${cities.id} in (${r.fromCityId}, ${r.toCityId})`);
      if (found.length !== new Set([r.fromCityId, r.toCityId]).size) throw new AppError('not_found');
      const [row] = await tx.insert(deliveryRates).values({ ...r, createdBy: actorId }).returning();
      await logActivity(tx, actorId, 'rate_changed', 'delivery_rate', `${r.fromCityId}-${r.toCityId}`, { amountHalalas: r.amountHalalas });
      return { ...r, changedAt: row!.createdAt };
    });
  }

  /**
   * The rate from the first pickup city to the most expensive delivery city, plus a fixed pay for each stop beyond the first two.
   * Null when one of the city pairs has no rate: the booking then waits for staff. Nothing is ever invented.
   */
  async quote(stops: { kind: 'pickup' | 'delivery'; cityId: number }[], vehicles: number, db: Database | Tx = this.db.q): Promise<Price | null> {
    const from = stops.find((s) => s.kind === 'pickup')!.cityId;
    const rates: number[] = [];
    for (const to of new Set(stops.filter((s) => s.kind === 'delivery').map((s) => s.cityId))) {
      const rate = await this.rate(from, to, db);
      if (rate === null) return null;
      rates.push(rate);
    }
    const s = await this.settings(db);
    return calculatePrice(Math.max(...rates) + s.extraStopHalalas * Math.max(0, stops.length - 2), vehicles, s.marginBps, s.vatBps);
  }
  async priceFrom(rateHalalas: number, vehicles: number, db: Database | Tx = this.db.q): Promise<Price> {
    const s = await this.settings(db);
    return calculatePrice(rateHalalas, vehicles, s.marginBps, s.vatBps);
  }
}
