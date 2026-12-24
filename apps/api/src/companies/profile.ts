import { Body, Controller, Injectable, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, AllowPending, Me } from '../common/access';
import { Doc } from '../common/docs';
import { email, name, OkDto, uuid } from '../common/dto';
import { AppError } from '../common/errors';
import { checkPassword, hashPassword } from '../auth/tokens';
import { Db } from '../db';
import { drivers, sessions, userRole, users } from '../db/schema';
import { logActivity } from '../notifications/messenger';

type ProfileEdit = { fullName?: string; email?: string; locale?: 'en' | 'ar' };
const MAX_TRIES = 10;

/** Staff who use "Login As" must not change how the customer signs in. */
function mustBeSelf(actor: Actor) { if (actor.actingFor) throw new AppError('forbidden'); }

@Injectable()
export class ProfileService {
  constructor(private db: Db) {}

  async update(actor: Actor, edit: ProfileEdit) {
    mustBeSelf(actor);
    return this.db.tx(async (tx) => {
      const [before] = await tx.select().from(users).where(eq(users.id, actor.id)).for('update');
      if (!Object.values(edit).some((v) => v !== undefined)) return before!;
      const [saved] = await tx.update(users).set(edit).where(eq(users.id, actor.id)).returning();
      // The carrier's driver list shows the same name.
      if (edit.fullName && actor.driverId) await tx.update(drivers).set({ fullName: edit.fullName }).where(eq(drivers.id, actor.driverId));
      if (actor.group === 'staff') await logActivity(tx, actor.id, 'profile_changed', 'user', actor.id, { ...edit });
      return saved!;
    });
  }

  async changePassword(actor: Actor, current: string, next: string) {
    mustBeSelf(actor);
    // A stolen session must not be able to guess the password without end.
    const key = `password:${actor.id}`;
    const tries = await this.db.redis.incr(key);
    if (tries === 1) await this.db.redis.expire(key, 15 * 60);
    if (tries > MAX_TRIES) throw new AppError('too_many_tries');
    const [user] = await this.db.q.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, actor.id));
    if (!await checkPassword(user!.passwordHash, current)) throw new AppError('validation', [{ field: 'current', problem: 'This password is not correct' }]);
    await this.db.redis.del(key);
    const passwordHash = await hashPassword(next);
    await this.db.tx(async (tx) => {
      await tx.update(users).set({ passwordHash }).where(eq(users.id, actor.id));
      await tx.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.userId, actor.id), ne(sessions.id, actor.sessionId), isNull(sessions.revokedAt)));
      if (actor.group === 'staff') await logActivity(tx, actor.id, 'password_changed', 'user', actor.id);
    });
  }
}

class ProfileEditDto extends createZodDto(z.object({ fullName: name, email, locale: z.enum(['en', 'ar']) }).partial()) {}
class PasswordDto extends createZodDto(z.object({ current: z.string().min(1).max(200), next: z.string().min(10, 'Use at least 10 characters').max(200) })) {}
class MyProfileDto extends createZodDto(z.object({ id: uuid, fullName: z.string(), phone: z.string(), email: z.string().nullable(), locale: z.string() })) {}

@ApiTags('Login')
@Controller('profile')
export class ProfileController {
  constructor(private profiles: ProfileService) {}

  @Patch() @AllowPending(...userRole.enumValues)
  @Doc({ summary: 'Change my name, email or language', returns: MyProfileDto, errors: ['validation', 'forbidden', 'already_exists'] })
  async update(@Me() me: Actor, @Body() b: ProfileEditDto) {
    const u = await this.profiles.update(me, b);
    return { id: u.id, fullName: u.fullName, phone: u.phone, email: u.email, locale: u.locale };
  }

  @Post('password') @AllowPending(...userRole.enumValues)
  @Doc({ summary: 'Change my password', details: 'Signs out all my other devices.', returns: OkDto, errors: ['validation', 'forbidden', 'too_many_tries'] })
  async password(@Me() me: Actor, @Body() b: PasswordDto) { await this.profiles.changePassword(me, b.current, b.next); return { ok: true }; }
}
