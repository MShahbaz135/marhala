import { Injectable } from '@nestjs/common';
import { and, eq, gt, isNull, or, sql } from 'drizzle-orm';
import type { Actor } from '../common/access';
import { AppError } from '../common/errors';
import { normalizePhone } from '../common/dto';
import { Database, Db, Tx } from '../db';
import { companies, loginCodes, sessions, users } from '../db/schema';
import { notify } from '../notifications/notify';
import { logActivity, Messenger } from '../notifications/messenger';
import { ACCESS_MINUTES, checkPassword, hashPassword, newCode, newSecret, REFRESH_DAYS, sha256, signAccess } from './tokens';

export type SignUp = {
  company: { kind: 'shipper' | 'carrier'; nameEn: string; nameAr: string; crNumber: string; taxNumber?: string; cityId?: number };
  user: { fullName: string; phone: string; email: string; password: string; locale: 'en' | 'ar' };
};
const CODE_MINUTES = { login: 2, reset: 10 } as const;
const MAX_TRIES = 10;
const WAIT_SECONDS = 15 * 60;
// Checked when the user does not exist, so the answer takes the same time and does not reveal who has an account.
const decoy = hashPassword('nobody-uses-this-password');

@Injectable()
export class AuthService {
  constructor(private db: Db, private messenger: Messenger) {}

  /** With `staff`, our own team adds the company. It is then approved at once. */
  async signUp(input: SignUp, staff?: Actor) {
    const passwordHash = await hashPassword(input.user.password);
    return this.db.tx(async (tx) => {
      const [company] = await tx.insert(companies).values({ ...input.company, phone: input.user.phone, email: input.user.email, ...(staff && { status: 'approved' as const, decidedBy: staff.id, decidedAt: sql`now()` }) }).returning();
      const [user] = await tx.insert(users).values({
        fullName: input.user.fullName, phone: input.user.phone, email: input.user.email, locale: input.user.locale,
        passwordHash, companyId: company!.id, role: input.company.kind === 'shipper' ? 'shipper_admin' : 'carrier_admin',
      }).returning();
      if (staff) await logActivity(tx, staff.id, 'company_added', 'company', company!.id, { person: user!.fullName });
      else await notify(tx, { staff: 'companies:write' }, { type: 'company_waiting', entity: 'company', entityId: company!.id, data: { nameEn: company!.nameEn, nameAr: company!.nameAr } });
      return { companyId: company!.id, userId: user!.id, status: company!.status };
    });
  }

  async login(login: string, password: string) {
    const key = login.includes('@') ? login.trim().toLowerCase() : normalizePhone(login);
    await this.stopGuessing(`login:${key}`);
    const user = await this.findUser(key);
    const correct = await checkPassword(user?.passwordHash ?? await decoy, password);
    if (!user || !correct) throw new AppError('wrong_login');
    if (!user.isActive) throw new AppError('account_blocked'); // only for someone who knows the password
    await this.db.redis.del(`login:${key}`);
    const challengeId = await this.sendCode(this.db.q, user, 'login');
    return { challengeId, expiresInSeconds: CODE_MINUTES.login * 60 };
  }

  async verifyLogin(challengeId: string, code: string) {
    const userId = await this.useCode(challengeId, code, 'login');
    return this.openSession(this.db.q, userId);
  }

  async refresh(token: string) {
    const [sessionId, secret] = token.split('.');
    if (!secret || !/^[0-9a-f-]{36}$/.test(sessionId!)) throw new AppError('unauthorized');
    const next = newSecret();
    const [row] = await this.db.q.update(sessions).set({ previousHash: sessions.tokenHash, tokenHash: sha256(next), rotatedAt: sql`now()` })
      .where(and(eq(sessions.id, sessionId!), eq(sessions.tokenHash, sha256(secret)), isNull(sessions.revokedAt), gt(sessions.expiresAt, sql`now()`))).returning();
    if (!row) {
      // An old token used again means that somebody copied it: close the whole session.
      // Within 10 seconds it is more likely a second browser tab, so that call is only refused.
      await this.db.q.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.id, sessionId!), eq(sessions.previousHash, sha256(secret)), sql`${sessions.rotatedAt} < now() - interval '10 seconds'`));
      throw new AppError('unauthorized');
    }
    return this.tokens(row.userId, row.id, next);
  }

  async logout(sessionId: string) {
    await this.db.q.update(sessions).set({ revokedAt: sql`now()` }).where(eq(sessions.id, sessionId));
  }

  /** Always gives the same answer, so nobody can find out which phone numbers have an account. */
  async forgotPassword(login: string) {
    const key = login.includes('@') ? login.trim().toLowerCase() : normalizePhone(login);
    await this.stopGuessing(`reset:${key}`, 5);
    const user = await this.findUser(key);
    const challengeId = user?.isActive ? await this.sendCode(this.db.q, user, 'reset') : crypto.randomUUID();
    return { challengeId, expiresInSeconds: CODE_MINUTES.reset * 60 };
  }

  async resetPassword(challengeId: string, code: string, password: string) {
    const userId = await this.useCode(challengeId, code, 'reset');
    const passwordHash = await hashPassword(password);
    await this.db.tx(async (tx) => {
      await tx.update(users).set({ passwordHash }).where(eq(users.id, userId));
      await tx.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
      await logActivity(tx, userId, 'password_reset', 'user', userId);
    });
  }

  async loginAs(staff: Actor, userId: string, reason: string) {
    if (staff.actingFor) throw new AppError('forbidden');
    const [user] = await this.db.q.select().from(users).where(eq(users.id, userId));
    if (!user || !user.isActive) throw new AppError('not_found');
    if (user.role.startsWith('staff')) throw new AppError('forbidden');
    return this.db.tx(async (tx) => {
      await logActivity(tx, staff.id, 'login_as', 'user', userId, { reason });
      return this.openSession(tx, userId, staff.id);
    });
  }

  async profile(actor: Actor) {
    const [row] = await this.db.q.select({ user: users, company: companies }).from(users).leftJoin(companies, eq(companies.id, users.companyId)).where(eq(users.id, actor.id));
    const { user, company } = row!;
    return {
      id: user.id, fullName: user.fullName, phone: user.phone, email: user.email, role: user.role, locale: user.locale, actingAsUser: actor.actingFor !== null, permissions: actor.permissions,
      company: company && { id: company.id, kind: company.kind, nameEn: company.nameEn, nameAr: company.nameAr, status: company.status, rejectionReason: company.rejectionReason },
    };
  }

  // ----- helpers -----
  private async findUser(login: string) {
    const [user] = await this.db.q.select().from(users).where(or(eq(sql`lower(${users.email})`, login), eq(users.phone, login)));
    return user;
  }

  private async stopGuessing(key: string, max = MAX_TRIES) {
    const tries = await this.db.redis.incr(key);
    if (tries === 1) await this.db.redis.expire(key, WAIT_SECONDS);
    if (tries > max) throw new AppError('too_many_tries');
  }

  private async sendCode(db: Database, user: typeof users.$inferSelect, purpose: 'login' | 'reset') {
    const code = newCode();
    const [row] = await db.insert(loginCodes).values({
      userId: user.id, purpose, codeHash: sha256(code), expiresAt: sql`now() + make_interval(mins => ${CODE_MINUTES[purpose]})`,
    }).returning({ id: loginCodes.id });
    await this.messenger.send(db, { channel: 'sms', to: user.phone, locale: user.locale, template: purpose === 'login' ? 'login_code' : 'reset_code', values: { code } });
    return row!.id;
  }

  /** One statement takes a try, so 20 guesses sent at the same moment still count as 20. */
  private async useCode(challengeId: string, code: string, purpose: 'login' | 'reset') {
    const [row] = await this.db.q.update(loginCodes)
      .set({ triesLeft: sql`${loginCodes.triesLeft} - 1`, usedAt: sql`case when ${loginCodes.codeHash} = ${sha256(code)} then now() end` })
      .where(and(eq(loginCodes.id, challengeId), eq(loginCodes.purpose, purpose), isNull(loginCodes.usedAt), gt(loginCodes.triesLeft, 0), gt(loginCodes.expiresAt, sql`now()`))).returning();
    if (!row?.usedAt || !row.userId) throw new AppError('wrong_code');
    return row.userId;
  }

  private async openSession(db: Database | Tx, userId: string, actorId?: string) {
    const secret = newSecret();
    const [s] = await db.insert(sessions).values({
      userId, tokenHash: sha256(secret), actorId,
      expiresAt: actorId ? sql`now() + interval '1 hour'` : sql`now() + make_interval(days => ${REFRESH_DAYS})`,
    }).returning({ id: sessions.id });
    return this.tokens(userId, s!.id, secret);
  }

  private async tokens(userId: string, sessionId: string, secret: string) {
    return { accessToken: await signAccess(userId, sessionId), expiresInSeconds: ACCESS_MINUTES * 60, refreshToken: `${sessionId}.${secret}` };
  }
}
