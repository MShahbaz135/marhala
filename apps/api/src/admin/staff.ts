import { Body, Controller, Get, Injectable, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, complete, Me, Needs, Permission, PERMISSIONS, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { email, IdParam, name, phone, time, uuid } from '../common/dto';
import { AppError } from '../common/errors';
import { hashPassword } from '../auth/tokens';
import { Db, Tx } from '../db';
import { sessions, userRole, users } from '../db/schema';
import { logActivity } from '../notifications/messenger';

type StaffRole = 'staff_admin' | 'staff_agent';
type NewStaff = { fullName: string; phone: string; email: string; password: string; role: StaffRole; permissions: Permission[]; locale: 'en' | 'ar' };
type StaffEdit = { role?: StaffRole; permissions?: Permission[]; isActive?: boolean };
type User = typeof users.$inferSelect;

const isStaff = inArray(users.role, ['staff_admin', 'staff_agent']);
/** Only agents have a list. An admin may do everything. */
const stored = (role: StaffRole, permissions: string[]) => role === 'staff_agent' ? complete(permissions) : null;
const closeSessions = (tx: Tx, userId: string) => tx.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
/** `{field: {from, to}}` for the fields that are really different. */
const changes = (before: User, after: User) => Object.fromEntries((['role', 'permissions', 'isActive'] as const)
  .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => [k, { from: before[k], to: after[k] }]));

@Injectable()
export class StaffService {
  constructor(private db: Db) {}

  list() { return this.db.q.select().from(users).where(isStaff).orderBy(users.fullName, users.id); }

  async add(actor: Actor, { password, role, permissions, ...person }: NewStaff) {
    const passwordHash = await hashPassword(password);
    return this.db.tx(async (tx) => {
      const [user] = await tx.insert(users).values({ ...person, role, permissions: stored(role, permissions), passwordHash }).returning();
      await logActivity(tx, actor.id, 'staff_added', 'user', user!.id, { role, permissions: user!.permissions });
      return user!;
    });
  }

  async update(actor: Actor, id: string, edit: StaffEdit) {
    if (id === actor.id) throw new AppError('forbidden');
    return this.db.tx(async (tx) => {
      // All active admins are locked first, so two admins cannot remove each other at the same moment.
      const admins = await tx.select({ id: users.id }).from(users).where(and(eq(users.role, 'staff_admin'), eq(users.isActive, true))).orderBy(users.id).for('update');
      const [user] = await tx.select().from(users).where(and(eq(users.id, id), isStaff)).for('update');
      if (!user) throw new AppError('not_found');
      const role = edit.role ?? (user.role as StaffRole);
      const isActive = edit.isActive ?? user.isActive;
      if (admins.length === 1 && admins[0]!.id === id && (role !== 'staff_admin' || !isActive)) throw new AppError('wrong_step');
      const [saved] = await tx.update(users).set({ role, isActive, permissions: stored(role, edit.permissions ?? user.permissions ?? []) }).where(eq(users.id, id)).returning();
      const changed = changes(user, saved!);
      // Closed for good, so that unblocking later does not bring an old session back.
      if (edit.isActive === false) await closeSessions(tx, id);
      if (Object.keys(changed).length) await logActivity(tx, actor.id, 'staff_changed', 'user', id, changed);
      return saved!;
    });
  }

  /** Customer users only. Staff are managed by a staff admin. */
  async setActive(actor: Actor, id: string, isActive: boolean) {
    return this.db.tx(async (tx) => {
      const [user] = await tx.select().from(users).where(eq(users.id, id)).for('update');
      if (!user) throw new AppError('not_found');
      if (user.role.startsWith('staff')) throw new AppError('forbidden');
      const [saved] = await tx.update(users).set({ isActive, blockedByStaff: !isActive }).where(eq(users.id, id)).returning();
      if (!isActive) await closeSessions(tx, id);
      if (user.isActive !== isActive) await logActivity(tx, actor.id, isActive ? 'user_unblocked' : 'user_blocked', 'user', id, changes(user, saved!));
      return saved!;
    });
  }
}

const role = z.enum(['staff_admin', 'staff_agent']);
const permissions = z.array(z.enum(PERMISSIONS));
const staffUser = z.object({ id: uuid, fullName: z.string(), phone: z.string(), email: z.string().nullable(), role: z.enum(userRole.enumValues), permissions, isActive: z.boolean(), createdAt: time });
class StaffDto extends createZodDto(staffUser) {}
class StaffListDto extends createZodDto(z.object({ items: z.array(staffUser) })) {}
class NewStaffDto extends createZodDto(z.object({
  fullName: name, phone, email, password: z.string().min(10, 'Use at least 10 characters').max(200), role,
  permissions: permissions.default([]).describe('Only for `staff_agent`. `write` and `delete` always bring `read` with them'), locale: z.enum(['en', 'ar']).default('en'),
})) {}
class StaffEditDto extends createZodDto(z.object({ role, permissions, isActive: z.boolean() }).partial()) {}
class ActiveDto extends createZodDto(z.object({ isActive: z.boolean() })) {}
class ActiveResultDto extends createZodDto(z.object({ id: uuid, isActive: z.boolean() })) {}

const view = (u: User) => ({
  id: u.id, fullName: u.fullName, phone: u.phone, email: u.email, role: u.role,
  permissions: u.role === 'staff_admin' ? [...PERMISSIONS] : complete(u.permissions ?? []), isActive: u.isActive, createdAt: u.createdAt,
});

@ApiTags('Staff')
@Controller('admin')
export class StaffController {
  constructor(private staff: StaffService) {}

  @Get('staff') @Allow('staff_admin')
  @Doc({ summary: 'Staff users', returns: StaffListDto })
  async list() { return { items: (await this.staff.list()).map(view) }; }

  @Post('staff') @Allow('staff_admin')
  @Doc({ summary: 'Add a staff user', returns: StaffDto, status: 201, errors: ['validation', 'already_exists'] })
  async add(@Me() me: Actor, @Body() b: NewStaffDto) { return view(await this.staff.add(me, b)); }

  @Patch('staff/:id') @Allow('staff_admin')
  @Doc({ summary: 'Change the role or permissions, or block', details: 'You cannot change yourself, and the last active admin stays. A blocked person is signed out at once.', returns: StaffDto, errors: ['validation', 'forbidden', 'not_found', 'wrong_step'] })
  async update(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: StaffEditDto) { return view(await this.staff.update(me, id, b)); }

  @Patch('users/:id') @Allow(...STAFF) @Needs('users:delete')
  @Doc({ summary: 'Block or unblock a customer user', details: 'A blocked person is signed out at once.', returns: ActiveResultDto, errors: ['validation', 'forbidden', 'not_found'] })
  async setActive(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: ActiveDto) {
    const user = await this.staff.setActive(me, id, b.isActive);
    return { id: user.id, isActive: user.isActive };
  }
}
