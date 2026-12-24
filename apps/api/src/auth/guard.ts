import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Access, ACCESS, NEEDS, Permission } from '../common/access';
import { AppError } from '../common/errors';
import { ActorReader } from './actor';

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private reflector: Reflector, private actors: ActorReader) {}
  async canActivate(ctx: ExecutionContext) {
    if (ctx.getType() !== 'http') return true; // the live map checks its own sign-in
    const access = this.reflector.getAllAndOverride<Access | undefined>(ACCESS, [ctx.getHandler(), ctx.getClass()]);
    if (access && 'public' in access) return true;
    const req = ctx.switchToHttp().getRequest();
    const actor = await this.actors.read(req.headers.authorization?.replace(/^Bearer /, ''));
    if (!actor) throw new AppError('unauthorized');
    if (!access || !access.roles.includes(actor.role)) throw new AppError('forbidden');
    if (access.needsApproval && !actor.companyApproved) throw new AppError('company_not_approved');
    const needs = this.reflector.getAllAndOverride<Permission | undefined>(NEEDS, [ctx.getHandler(), ctx.getClass()]);
    if (needs && actor.group === 'staff' && !actor.permissions.includes(needs)) throw new AppError('forbidden');
    req.actor = actor;
    return true;
  }
}
