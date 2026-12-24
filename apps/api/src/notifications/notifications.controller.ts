import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, AllowPending, Me } from '../common/access';
import { Doc } from '../common/docs';
import { OkDto, pageOf, pageQuery, time, toPage, uuid } from '../common/dto';
import { Db } from '../db';
import { notifications, userRole } from '../db/schema';

const notification = z.object({
  id: z.int(), type: z.string().describe('The apps have the text for each type, in both languages'), entity: z.string().nullable(), entityId: uuid.nullable(),
  data: z.record(z.string(), z.unknown()), readAt: time.nullable(), createdAt: time,
});
class NotificationPageDto extends createZodDto(pageOf(notification)) {}
class NotificationQuery extends createZodDto(pageQuery.extend({ unread: z.enum(['true', 'false']).default('false').transform((v) => v === 'true').describe('`true` shows only unread ones') })) {}
class UnreadDto extends createZodDto(z.object({ unread: z.int() })) {}
class ReadDto extends createZodDto(z.object({ ids: z.array(z.int().positive()).max(500).optional().describe('All when left out') })) {}

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private db: Db) {}

  @Get() @AllowPending(...userRole.enumValues)
  @Doc({ summary: 'My notifications', details: 'Newest first.', returns: NotificationPageDto, errors: ['validation'] })
  async list(@Me() me: Actor, @Query() q: NotificationQuery) {
    const rows = await this.db.q.select().from(notifications)
      .where(and(eq(notifications.userId, me.id), q.unread ? isNull(notifications.readAt) : undefined, q.cursor ? lt(notifications.id, Number(q.cursor) || 0) : undefined))
      .orderBy(desc(notifications.id)).limit(q.limit + 1);
    return toPage(rows, q.limit, (n) => n.id, (n) => ({ id: n.id, type: n.type, entity: n.entity, entityId: n.entityId, data: n.data, readAt: n.readAt, createdAt: n.createdAt }));
  }

  @Get('count') @AllowPending(...userRole.enumValues)
  @Doc({ summary: 'How many are unread', returns: UnreadDto })
  async count(@Me() me: Actor) {
    return { unread: await this.db.q.$count(notifications, and(eq(notifications.userId, me.id), isNull(notifications.readAt))) };
  }

  @Post('read') @AllowPending(...userRole.enumValues)
  @Doc({ summary: 'Mark as read', returns: OkDto, errors: ['validation'] })
  async read(@Me() me: Actor, @Body() b: ReadDto) {
    if (b.ids?.length !== 0) await this.db.q.update(notifications).set({ readAt: sql`now()` })
      .where(and(eq(notifications.userId, me.id), isNull(notifications.readAt), b.ids ? inArray(notifications.id, b.ids) : undefined));
    return { ok: true };
  }
}
