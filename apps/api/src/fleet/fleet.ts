import { Injectable } from '@nestjs/common';
import { and, eq, getTableColumns, gte, inArray, sql } from 'drizzle-orm';
import type { Actor, CompanyRef } from '../common/access';
import { AppError } from '../common/errors';
import { todayInRiyadh } from '../common/numbers';
import { hashPassword } from '../auth/tokens';
import { newest, olderThan, searchIn } from '../companies/companies';
import { Db, Tx } from '../db';
import { companies, drivers, orders, users, vehicles } from '../db/schema';
import { ACTIVE } from '../orders/steps';

type Page = { cursor?: string; limit: number; search?: string; active?: boolean };
export type NewDriver = { fullName: string; phone: string; nationalId: string; licenseNumber: string; licenseExpiresOn: string; password: string; locale: 'en' | 'ar' };
export type DriverEdit = Partial<Pick<typeof drivers.$inferSelect, 'fullName' | 'licenseNumber' | 'licenseExpiresOn' | 'isActive'>>;
export type NewVehicle = Pick<typeof vehicles.$inferSelect, 'plate' | 'type' | 'capacityKg' | 'registrationExpiresOn'>;
export type VehicleEdit = Partial<NewVehicle & { isActive: boolean }>;

/** A carrier sees only its own fleet. Staff see every fleet. */
const scope = (actor: Actor, table: typeof drivers | typeof vehicles) => actor.group === 'staff' ? undefined : eq(table.companyId, actor.companyId!);
const hasValues = (edit: object) => Object.values(edit).some((v) => v !== undefined);

@Injectable()
export class FleetService {
  constructor(private db: Db) {}

  /** Staff see many fleets, so each driver and vehicle comes with its company. A carrier knows its own. */
  async withCompany<T extends { companyId: string }>(actor: Actor, rows: T[]): Promise<(T & { company: CompanyRef | null })[]> {
    const ids = [...new Set(rows.map((r) => r.companyId))];
    const found = actor.group === 'staff' && ids.length ? await this.db.q.select({ id: companies.id, nameEn: companies.nameEn, nameAr: companies.nameAr }).from(companies).where(inArray(companies.id, ids)) : [];
    return rows.map((r) => ({ ...r, company: found.find((c) => c.id === r.companyId) ?? null }));
  }

  drivers(actor: Actor, q: Page) {
    return this.db.q.select().from(drivers)
      .where(and(scope(actor, drivers), q.active === undefined ? undefined : eq(drivers.isActive, q.active), searchIn(q.search, drivers.fullName, drivers.phone, drivers.nationalId, drivers.licenseNumber), olderThan(drivers, q.cursor)))
      .orderBy(...newest(drivers)).limit(q.limit + 1);
  }

  async driver(actor: Actor, id: string) {
    const [driver] = await this.db.q.select().from(drivers).where(and(eq(drivers.id, id), scope(actor, drivers)));
    if (!driver) throw new AppError('not_found');
    return driver;
  }

  /** The sign-in user and the driver are saved together or not at all. */
  async addDriver(actor: Actor, { password, locale, ...input }: NewDriver) {
    const passwordHash = await hashPassword(password);
    return this.db.tx(async (tx) => {
      const [user] = await tx.insert(users).values({ fullName: input.fullName, phone: input.phone, locale, passwordHash, role: 'driver', companyId: actor.companyId }).returning({ id: users.id });
      const [driver] = await tx.insert(drivers).values({ ...input, companyId: actor.companyId!, userId: user!.id }).returning();
      return driver!;
    });
  }

  async updateDriver(actor: Actor, id: string, edit: DriverEdit) {
    return this.db.tx(async (tx) => {
      const [driver] = await tx.select().from(drivers).where(and(eq(drivers.id, id), scope(actor, drivers))).for('update');
      if (!driver) throw new AppError('not_found');
      if (!hasValues(edit)) return driver;
      if (edit.isActive === false && await this.onTrip(tx, eq(orders.driverId, id))) throw new AppError('driver_busy');
      const [saved] = await tx.update(drivers).set(edit).where(eq(drivers.id, id)).returning();
      if (edit.fullName) await tx.update(users).set({ fullName: edit.fullName }).where(eq(users.id, driver.userId));
      return saved!;
    });
  }

  availableDrivers(actor: Actor) {
    const active = sql.join(ACTIVE.map((s) => sql`${s}`), sql`, `);
    return this.db.q.select({
      ...getTableColumns(drivers),
      assignedCount: sql<number>`(select count(*)::int from orders o where o.driver_id = ${drivers}.id and o.status = 'assigned')`,
    }).from(drivers)
      .where(and(eq(drivers.companyId, actor.companyId!), eq(drivers.isActive, true), gte(drivers.licenseExpiresOn, todayInRiyadh()),
        sql`not exists (select 1 from orders o where o.driver_id = ${drivers}.id and o.status in (${active}))`))
      .orderBy(drivers.fullName, drivers.id);
  }

  vehicles(actor: Actor, q: Page) {
    return this.db.q.select().from(vehicles)
      .where(and(scope(actor, vehicles), q.active === undefined ? undefined : eq(vehicles.isActive, q.active), searchIn(q.search, vehicles.plate), olderThan(vehicles, q.cursor)))
      .orderBy(...newest(vehicles)).limit(q.limit + 1);
  }

  async vehicle(actor: Actor, id: string) {
    const [vehicle] = await this.db.q.select().from(vehicles).where(and(eq(vehicles.id, id), scope(actor, vehicles)));
    if (!vehicle) throw new AppError('not_found');
    return vehicle;
  }

  async addVehicle(actor: Actor, input: NewVehicle) {
    const [vehicle] = await this.db.q.insert(vehicles).values({ ...input, companyId: actor.companyId! }).returning();
    return vehicle!;
  }

  async updateVehicle(actor: Actor, id: string, edit: VehicleEdit) {
    return this.db.tx(async (tx) => {
      const [vehicle] = await tx.select().from(vehicles).where(and(eq(vehicles.id, id), scope(actor, vehicles))).for('update');
      if (!vehicle) throw new AppError('not_found');
      if (!hasValues(edit)) return vehicle;
      if (edit.isActive === false && await this.onTrip(tx, eq(orders.vehicleId, id))) throw new AppError('not_available');
      const [saved] = await tx.update(vehicles).set(edit).where(eq(vehicles.id, id)).returning();
      return saved!;
    });
  }

  private async onTrip(tx: Tx, whose: ReturnType<typeof eq>) {
    const [order] = await tx.select({ id: orders.id }).from(orders).where(and(whose, inArray(orders.status, ACTIVE))).limit(1);
    return !!order;
  }
}
