import { Injectable } from '@nestjs/common';
import { and, desc, eq, ilike, inArray, isNull, notInArray, or, sql, SQL } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { type Actor, isStaff } from '../common/access';
import { AppError } from '../common/errors';
import { hashPassword } from '../auth/tokens';
import { Db, Tx } from '../db';
import { approvedCarriers, cities, companies, companyDocuments, sessions, users } from '../db/schema';
import { FilesService } from '../files/files';
import { logActivity, Messenger } from '../notifications/messenger';
import { notify } from '../notifications/notify';

// ----- shared by the master data services -----
/** Matches the text anywhere. `%`, `_` and `\` in it are ordinary characters. */
export const contains = (search: string) => `%${search.replace(/[%_\\]/g, '\\$&')}%`;
export const searchIn = (search: string | undefined, ...columns: AnyPgColumn[]) => search ? or(...columns.map((c) => ilike(c, contains(search)))) : undefined;

type Sorted = PgTable & { id: AnyPgColumn; createdAt: AnyPgColumn };
export const newest = (t: Sorted) => [desc(t.createdAt), desc(t.id)];
/** The cursor is the last row's ID. The database compares its time, because a JavaScript Date loses microseconds. */
export const olderThan = (t: Sorted, cursor: string | undefined): SQL | undefined =>
  cursor ? sql`(${t.createdAt}, ${t.id}) < (select created_at, id from ${t} where id = ${cursor})` : undefined;

export async function mustCity(db: Db | Tx, cityId: number) {
  const q = db instanceof Db ? db.q : db;
  const [city] = await q.select({ id: cities.id }).from(cities).where(eq(cities.id, cityId));
  if (!city) throw new AppError('not_found', { field: 'cityId' });
}

// ----- companies -----
type Company = typeof companies.$inferSelect;
export type CompanyEdit = Partial<Pick<Company, 'nameEn' | 'nameAr' | 'crNumber' | 'phone' | 'email' | 'taxNumber' | 'cityId'>>;
export type NewMember = { fullName: string; phone: string; email: string; password: string; role: 'admin' | 'member'; locale: 'en' | 'ar' };
export type NewDocument = { kind: string; fileId: string; expiresOn?: string };
type Page = { cursor?: string; limit: number; search?: string };

@Injectable()
export class CompaniesService {
  constructor(private db: Db, private files: FilesService, private messenger: Messenger) {}

  list(q: Page & { kind?: Company['kind']; status?: Company['status'] }) {
    return this.db.q.select().from(companies)
      .where(and(q.kind && eq(companies.kind, q.kind), q.status && eq(companies.status, q.status), searchIn(q.search, companies.nameEn, companies.nameAr, companies.crNumber), olderThan(companies, q.cursor)))
      .orderBy(...newest(companies)).limit(q.limit + 1);
  }

  async get(actor: Actor, id: string) {
    this.mustBeOwn(actor, id);
    const [company] = await this.db.q.select().from(companies).where(eq(companies.id, id));
    if (!company) throw new AppError('not_found');
    const documents = await this.db.q.select().from(companyDocuments).where(eq(companyDocuments.companyId, id)).orderBy(...newest(companyDocuments));
    return { ...company, documents };
  }

  async update(actor: Actor, id: string, edit: CompanyEdit) {
    this.mustBeOwn(actor, id);
    return this.db.tx(async (tx) => {
      const company = await this.lock(tx, id);
      if (!Object.values(edit).some((v) => v !== undefined)) return company;
      if (edit.cityId) await mustCity(tx, edit.cityId);
      if (edit.crNumber && edit.crNumber !== company.crNumber && company.status === 'approved' && !isStaff(actor)) throw new AppError('validation', [{ field: 'crNumber', problem: 'Only our team can change this after the approval' }]);
      const [saved] = await tx.update(companies).set({ ...edit, ...(company.status === 'rejected' && !isStaff(actor) && { status: 'pending' as const }) }).where(eq(companies.id, id)).returning();
      if (isStaff(actor)) await logActivity(tx, actor.id, 'company_changed', 'company', id, { fields: Object.keys(edit) });
      else if (company.status === 'rejected') await notify(tx, { staff: 'companies:write' }, { type: 'company_waiting', entity: 'company', entityId: id, data: { nameEn: saved!.nameEn, nameAr: saved!.nameAr } });
      return saved!;
    });
  }

  approve(staff: Actor, id: string) {
    return this.decide(staff, id, ['pending', 'rejected'], 'approved', null);
  }

  reject(staff: Actor, id: string, reason: string) {
    return this.decide(staff, id, ['pending', 'approved'], 'rejected', reason);
  }

  private decide(staff: Actor, id: string, from: Company['status'][], status: 'approved' | 'rejected', reason: string | null) {
    return this.db.tx(async (tx) => {
      const company = await this.lock(tx, id);
      if (!from.includes(company.status)) throw new AppError('wrong_step');
      const [saved] = await tx.update(companies).set({ status, rejectionReason: reason, decidedBy: staff.id, decidedAt: sql`now()` }).where(eq(companies.id, id)).returning();
      // A company has no language of its own, so its first admin's language is used.
      const [admin] = await tx.select({ locale: users.locale }).from(users).where(and(eq(users.companyId, id), eq(users.role, `${company.kind}_admin`))).orderBy(users.createdAt).limit(1);
      await this.messenger.send(tx, { channel: 'email', to: company.email, locale: admin?.locale ?? 'en', template: `company_${status}`, values: reason ? { reason } : undefined });
      await notify(tx, { companyId: id }, { type: `company_${status}`, entity: 'company', entityId: id, data: reason ? { reason } : {} });
      await logActivity(tx, staff.id, `company_${status}`, 'company', id, reason ? { reason } : {});
      return saved!;
    });
  }

  async addDocument(actor: Actor, id: string, input: NewDocument) {
    this.mustBeOwn(actor, id);
    return this.db.tx(async (tx) => {
      await this.files.mustOwn(tx, actor, [input.fileId], false);
      if (isStaff(actor)) await this.lock(tx, id);
      const [saved] = await tx.insert(companyDocuments).values({ ...input, companyId: id }).returning();
      if (isStaff(actor)) await logActivity(tx, actor.id, 'company_paper_added', 'company', id, { kind: input.kind });
      return saved!;
    });
  }

  async removeDocument(actor: Actor, id: string, documentId: string) {
    this.mustBeOwn(actor, id);
    await this.db.tx(async (tx) => {
      const [gone] = await tx.delete(companyDocuments).where(and(eq(companyDocuments.id, documentId), eq(companyDocuments.companyId, id))).returning();
      if (!gone) throw new AppError('not_found');
      if (isStaff(actor)) await logActivity(tx, actor.id, 'company_paper_removed', 'company', id, { kind: gone.kind });
    });
  }

  // ----- members (drivers are managed by the fleet service) -----
  members(actor: Actor, id: string) {
    this.mustBeOwn(actor, id);
    return this.db.q.select().from(users).where(and(eq(users.companyId, id), notInArray(users.role, ['driver']))).orderBy(users.createdAt, users.id);
  }

  async addMember(actor: Actor, id: string, { password, role, ...person }: NewMember) {
    this.mustBeOwn(actor, id);
    const passwordHash = await hashPassword(password);
    return this.db.tx(async (tx) => {
      const { kind } = await this.lock(tx, id);
      const [user] = await tx.insert(users).values({ ...person, companyId: id, role: `${kind}_${role}`, passwordHash }).returning();
      if (isStaff(actor)) await logActivity(tx, actor.id, 'person_added', 'user', user!.id, { role: user!.role });
      return user!;
    });
  }

  async updateMember(actor: Actor, id: string, userId: string, edit: { isActive?: boolean; role?: 'admin' | 'member' }) {
    this.mustBeOwn(actor, id);
    if (userId === actor.id) throw new AppError('forbidden');
    return this.db.tx(async (tx) => {
      const [user] = await tx.select().from(users).where(and(eq(users.id, userId), eq(users.companyId, id), notInArray(users.role, ['driver']))).for('update');
      if (!user) throw new AppError('not_found');
      if (edit.isActive === undefined && !edit.role) return user;
      if (edit.isActive && user.blockedByStaff && !isStaff(actor)) throw new AppError('blocked_by_staff');
      const { kind } = await this.lock(tx, id), byStaff = isStaff(actor);
      const [saved] = await tx.update(users).set({ isActive: edit.isActive, role: edit.role && `${kind}_${edit.role}`, ...(byStaff && edit.isActive !== undefined && { blockedByStaff: !edit.isActive }) }).where(eq(users.id, userId)).returning();
      if (byStaff && user.isActive !== saved!.isActive) await logActivity(tx, actor.id, saved!.isActive ? 'user_unblocked' : 'user_blocked', 'user', userId);
      if (byStaff && user.role !== saved!.role) await logActivity(tx, actor.id, 'person_changed', 'user', userId, { role: { from: user.role, to: saved!.role } });
      // Closed for good, so that unblocking later does not bring an old session back.
      if (edit.isActive === false) await tx.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
      return saved!;
    });
  }

  /** Approved companies by name, for staff who work for one of them. */
  choices(q: Page & { kind?: Company['kind']; id?: string }) {
    return this.db.q.select().from(companies)
      .where(and(eq(companies.status, 'approved'), q.id ? eq(companies.id, q.id) : undefined, q.kind && eq(companies.kind, q.kind), searchIn(q.search, companies.nameEn, companies.nameAr, companies.crNumber), olderThan(companies, q.cursor)))
      .orderBy(...newest(companies)).limit(q.limit + 1);
  }

  // ----- carriers a shipper can choose -----
  carriers(q: Page) {
    return this.db.q.select().from(companies)
      .where(and(this.isApprovedCarrier(), searchIn(q.search, companies.nameEn, companies.nameAr), olderThan(companies, q.cursor)))
      .orderBy(...newest(companies)).limit(q.limit + 1);
  }

  approved(shipperId: string) {
    const mine = this.db.q.select({ id: approvedCarriers.carrierId }).from(approvedCarriers).where(eq(approvedCarriers.shipperId, shipperId));
    return this.db.q.select().from(companies).where(inArray(companies.id, mine)).orderBy(companies.nameEn, companies.id);
  }

  async addApproved(shipperId: string, carrierId: string) {
    const [carrier] = await this.db.q.select({ id: companies.id }).from(companies).where(and(eq(companies.id, carrierId), this.isApprovedCarrier()));
    if (!carrier) throw new AppError('not_found');
    await this.db.q.insert(approvedCarriers).values({ shipperId, carrierId }).onConflictDoNothing();
  }

  async removeApproved(shipperId: string, carrierId: string) {
    const gone = await this.db.q.delete(approvedCarriers).where(and(eq(approvedCarriers.shipperId, shipperId), eq(approvedCarriers.carrierId, carrierId))).returning();
    if (!gone.length) throw new AppError('not_found');
  }

  // ----- helpers -----
  private isApprovedCarrier() { return and(eq(companies.kind, 'carrier'), eq(companies.status, 'approved')); }
  /** Staff work with every company. What they may do there is decided by the route. */
  private mustBeOwn(actor: Actor, id: string) { if (!isStaff(actor) && actor.companyId !== id) throw new AppError('not_found'); }
  private async lock(tx: Tx, id: string) {
    const [company] = await tx.select().from(companies).where(eq(companies.id, id)).for('update');
    if (!company) throw new AppError('not_found');
    return company;
  }
}
