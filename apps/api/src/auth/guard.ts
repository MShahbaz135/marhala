import { CallHandler, CanActivate, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { and, eq } from 'drizzle-orm';
import { concatMap } from 'rxjs';
import { Access, ACCESS, Actor, Behalf, BEHALF, isStaff, may, NEEDS, Permission } from '../common/access';
import { AppError } from '../common/errors';
import { Db } from '../db';
import { companies } from '../db/schema';
import { logActivity } from '../notifications/messenger';
import { ActorReader } from './actor';

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private reflector: Reflector, private actors: ActorReader, private db: Db) {}
  async canActivate(ctx: ExecutionContext) {
    if (ctx.getType() !== 'http') return true; // the live map checks its own sign-in
    const where = [ctx.getHandler(), ctx.getClass()];
    const access = this.reflector.getAllAndOverride<Access | undefined>(ACCESS, where);
    if (access && 'public' in access) return true;
    const req = ctx.switchToHttp().getRequest();
    const actor = await this.actors.read(req.headers.authorization?.replace(/^Bearer /, ''));
    if (!actor) throw new AppError('unauthorized');
    if (!access || !access.roles.includes(actor.role)) throw new AppError('forbidden');
    if (access.needsApproval && !actor.companyApproved) throw new AppError('company_not_approved');
    const needs = this.reflector.getAllAndOverride<Permission[] | undefined>(NEEDS, where);
    if (needs && !may(actor, ...needs)) throw new AppError('forbidden');
    const behalf = this.reflector.getAllAndOverride<Behalf | undefined>(BEHALF, where);
    req.actor = behalf && isStaff(actor) ? await this.forCompany(actor, behalf, req.query.companyId, req.method === 'GET') : actor;
    return true;
  }

  /** Staff keep their own ID, so everything they do is saved under their own name. */
  private async forCompany(actor: Actor, { kind, optional }: Behalf, id: unknown, reading: boolean): Promise<Actor> {
    const wrong = (problem: string) => new AppError('validation', [{ field: 'companyId', problem }]);
    if (id === undefined || id === '') { if (optional) return actor; throw wrong('Choose a company first'); }
    if (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw wrong('Choose a company first');
    const [c] = await this.db.q.select({ id: companies.id, nameEn: companies.nameEn, nameAr: companies.nameAr, status: companies.status }).from(companies).where(and(eq(companies.id, id), eq(companies.kind, kind)));
    if (!c) throw new AppError('not_found', { field: 'companyId' });
    if (!reading && c.status !== 'approved') throw wrong('Approve this company first');
    return { ...actor, group: kind, companyId: c.id, onBehalfOf: { id: c.id, nameEn: c.nameEn, nameAr: c.nameAr } };
  }
}

/** Writes every change that staff make for a company, in one place, so that no route can forget it. */
@Injectable()
export class BehalfLog implements NestInterceptor {
  constructor(private reflector: Reflector, private db: Db) {}
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const log = ctx.getType() === 'http' ? this.reflector.get<Behalf | undefined>(BEHALF, ctx.getHandler())?.log : undefined;
    const req = log && ctx.switchToHttp().getRequest(), actor = req?.actor as Actor | undefined;
    if (!log || !actor?.onBehalfOf) return next.handle();
    const company = actor.onBehalfOf, [action, entity] = log;
    return next.handle().pipe(concatMap(async (answer: { id?: string; saved?: boolean } | undefined) => {
      if (answer?.saved === false) return answer; // the test run of an import
      const id = entity === 'company' ? company.id : req.params.id ?? answer?.id ?? company.id;
      // Only the names of the fields: a value can be a password.
      await logActivity(this.db.q, actor.id, action, entity, id, { company, ...(req.method === 'PATCH' && { fields: Object.keys(req.body ?? {}) }) });
      return answer;
    }));
  }
}
