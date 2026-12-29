import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Actor, complete, groupOf, PERMISSIONS, Role } from '../common/access';
import { Db } from '../db';
import { readAccess } from './tokens';

@Injectable()
export class ActorReader {
  constructor(private db: Db) {}
  /** The database is asked on every call, so a blocked user or a signed-out session stops working at once. */
  async read(token: string | undefined): Promise<Actor | null> {
    const ids = token ? await readAccess(token) : null;
    if (!ids) return null;
    const { rows } = await this.db.q.execute<{ id: string; role: Role; company_id: string | null; locale: string; status: string | null; driver_id: string | null; acting: string | null; permissions: string[] | null }>(sql`
      select u.id, u.role, u.company_id, u.locale, u.permissions, c.status, d.id as driver_id, s.actor_id as acting
      from sessions s join users u on u.id = s.user_id
      left join companies c on c.id = u.company_id left join drivers d on d.user_id = u.id
      where s.id = ${ids.sessionId} and u.id = ${ids.userId} and s.revoked_at is null and s.expires_at > now()
        and u.is_active and (d.id is null or d.is_active)`);
    const r = rows[0];
    return r ? { id: r.id, role: r.role, group: groupOf(r.role), companyId: r.company_id, companyApproved: r.company_id === null || r.status === 'approved', driverId: r.driver_id, sessionId: ids.sessionId, locale: r.locale, actingFor: r.acting,
      permissions: r.role === 'staff_admin' ? [...PERMISSIONS] : r.role === 'staff_agent' ? complete(r.permissions ?? []) : [] } : null;
  }
}
