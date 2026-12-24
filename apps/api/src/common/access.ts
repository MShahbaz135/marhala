import { applyDecorators, createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { ApiBearerAuth, ApiExtension } from '@nestjs/swagger';
import type { userRole } from '../db/schema';

export type Role = (typeof userRole.enumValues)[number];
export type Group = 'staff' | 'shipper' | 'carrier' | 'driver';
export const STAFF: Role[] = ['staff_admin', 'staff_agent'];
export const SHIPPER: Role[] = ['shipper_admin', 'shipper_member'];
export const CARRIER: Role[] = ['carrier_admin', 'carrier_member'];

/** What a staff agent may be allowed to change. A staff admin may do everything. Reading the staff screens needs no permission, except the ones named here. */
export const PERMISSIONS = ['companies', 'pricing', 'bookings', 'users', 'login_as', 'reports', 'settings', 'activity_log'] as const;
export type Permission = (typeof PERMISSIONS)[number];

export type Actor = {
  id: string; role: Role; group: Group; companyId: string | null; companyApproved: boolean;
  driverId: string | null; sessionId: string; locale: string; actingFor: string | null;
  permissions: Permission[]; // empty for everybody who is not staff
};
export const groupOf = (role: Role): Group => role === 'driver' ? 'driver' : (role.split('_')[0] as Group);

export const ACCESS = 'access';
export type Access = { public: true } | { roles: Role[]; needsApproval: boolean };

/** No login. Every use is on the reviewed list in test/routes.test.ts. */
export const Public = () => SetMetadata(ACCESS, { public: true } satisfies Access);
/** Who may call this route. A route without `Allow` or `Public` is refused, so nothing is open by mistake. */
export const Allow = (...roles: Role[]) => allow(roles, true);
/** The same, but also for a company that is still waiting for approval. */
export const AllowPending = (...roles: Role[]) => allow(roles, false);
/** For staff: the permission this route needs. Shippers and carriers on the same route are not affected. */
export const NEEDS = 'needs';
export const Needs = (permission: Permission) => applyDecorators(SetMetadata(NEEDS, permission), ApiExtension('x-permission', permission));
const allow = (roles: Role[], needsApproval: boolean) => applyDecorators(
  SetMetadata(ACCESS, { roles, needsApproval } satisfies Access), ApiBearerAuth(), ApiExtension('x-roles', roles));

export const Me = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => ctx.switchToHttp().getRequest().actor);
