import { applyDecorators, createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { ApiBearerAuth, ApiExtension, ApiQuery } from '@nestjs/swagger';
import type { companyKind, userRole } from '../db/schema';
import { AppError } from './errors';

export type Role = (typeof userRole.enumValues)[number];
export type Group = 'staff' | 'shipper' | 'carrier' | 'driver';
export const STAFF: Role[] = ['staff_admin', 'staff_agent'];
export const SHIPPER: Role[] = ['shipper_admin', 'shipper_member'];
export const CARRIER: Role[] = ['carrier_admin', 'carrier_member'];

/**
 * Every part of the platform, with what our own team can do there. A staff admin may do everything. A staff agent has a list of these.
 * `read` is seeing it. `write` is adding and changing. `delete` is taking away: cancel, reject, block, switch off, archive or remove.
 */
export const MODULES = {
  dashboard: ['read'],
  tracking: ['read'],
  bookings: ['read', 'write', 'delete'],
  orders: ['read', 'write'],
  companies: ['read', 'write', 'delete'],
  users: ['read', 'write', 'delete'],
  fleet: ['read', 'write', 'delete'],
  places: ['read', 'write', 'delete'],
  products: ['read', 'write', 'delete'],
  pricing: ['read', 'write'],
  invoices: ['read'],
  reports: ['read'],
  settings: ['read', 'write'],
  activity_log: ['read'],
  login_as: ['write'],
} as const;
type Modules = typeof MODULES;
export type Module = keyof Modules;
export type Permission = { [M in Module]: `${M}:${Modules[M][number]}` }[Module];
export const PERMISSIONS = Object.entries(MODULES).flatMap(([m, actions]) => actions.map((a) => `${m}:${a}`)) as [Permission, ...Permission[]];
/** A clean list in the usual order. Who may change something may also see it. */
export const complete = (list: readonly string[]) => PERMISSIONS.filter((p) => list.includes(p) || (p.endsWith(':read') && list.some((x) => x.startsWith(p.replace(/read$/, '')))));

export type CompanyRef = { id: string; nameEn: string; nameAr: string };
export type Actor = {
  id: string; role: Role; group: Group; companyId: string | null; companyApproved: boolean;
  driverId: string | null; sessionId: string; locale: string; actingFor: string | null;
  permissions: Permission[]; // empty for everybody who is not staff
  /** Set when staff work for a company. `group` and `companyId` are then those of the company, and `id` is still the staff person. */
  onBehalfOf?: CompanyRef;
};
export const groupOf = (role: Role): Group => role === 'driver' ? 'driver' : (role.split('_')[0] as Group);
export const isStaff = (actor: Pick<Actor, 'role'>) => actor.role.startsWith('staff');
/** False only for staff without any of these permissions. Shippers and carriers have their own rules. */
export const may = (actor: Pick<Actor, 'role' | 'permissions'>, ...anyOf: Permission[]) => !isStaff(actor) || anyOf.some((p) => actor.permissions.includes(p));
/** For a change that can also switch something off: `isActive` needs `delete`, every other field needs `write`. */
export function mustEdit(actor: Actor, module: 'users' | 'fleet' | 'products', edit: { isActive?: boolean }) {
  const { isActive, ...rest } = edit;
  if (isActive !== undefined && !may(actor, `${module}:delete`)) throw new AppError('forbidden');
  if (Object.values(rest).some((v) => v !== undefined) && !may(actor, `${module}:write`)) throw new AppError('forbidden');
}

export const ACCESS = 'access';
export type Access = { public: true } | { roles: Role[]; needsApproval: boolean };

/** No login. Every use is on the reviewed list in test/routes.test.ts. */
export const Public = () => SetMetadata(ACCESS, { public: true } satisfies Access);
/** Who may call this route. A route without `Allow` or `Public` is refused, so nothing is open by mistake. */
export const Allow = (...roles: Role[]) => allow(roles, true);
/** The same, but also for a company that is still waiting for approval. */
export const AllowPending = (...roles: Role[]) => allow(roles, false);
/** For staff: one of these permissions is needed. Shippers and carriers on the same route are not affected. */
export const NEEDS = 'needs';
export const Needs = (...anyOf: Permission[]) => applyDecorators(SetMetadata(NEEDS, anyOf), ApiExtension('x-permission', anyOf));
const allow = (roles: Role[], needsApproval: boolean) => applyDecorators(
  SetMetadata(ACCESS, { roles, needsApproval } satisfies Access), ApiBearerAuth(), ApiExtension('x-roles', roles));

/**
 * A route of a shipper or carrier that staff may also use for one company: they add `?companyId=`. The service then works as if that company called.
 * `log` is what the activity log says after a change: the action and the kind of record. Every change needs it, and a test looks for it.
 * `optional` is for lists where staff may also leave the company out and see everything.
 */
export const BEHALF = 'behalf';
export type Behalf = { kind: (typeof companyKind.enumValues)[number]; log?: readonly [action: string, entity: string]; optional?: boolean };
export const OnBehalf = (kind: Behalf['kind'], options: Omit<Behalf, 'kind'> = {}) => applyDecorators(
  SetMetadata(BEHALF, { kind, ...options } satisfies Behalf),
  ApiQuery({ name: 'companyId', required: false, type: String, description: `Only for staff: the ${kind} they work for${options.optional ? '. Leave it out to see every company' : ''}` }));

export const Me = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => ctx.switchToHttp().getRequest().actor);
