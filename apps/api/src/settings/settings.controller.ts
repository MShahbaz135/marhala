import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { sql } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, AllowPending, Me, Needs, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { AppError } from '../common/errors';
import { Db } from '../db';
import { appSettings, userRole } from '../db/schema';
import { logActivity } from '../notifications/messenger';
import { readSettings, Settings } from './settings';

class SettingsDto extends createZodDto(Settings) {}
class SettingsEditDto extends createZodDto(Settings.partial()) {}
class SupportDto extends createZodDto(Settings.pick({ supportPhone: true, supportEmail: true, maxAttempts: true })) {}

@ApiTags('Settings')
@Controller()
export class SettingsController {
  constructor(private db: Db) {}

  @Get('settings') @Allow(...STAFF) @Needs('settings:read')
  @Doc({ summary: 'All settings', returns: SettingsDto })
  get() { return readSettings(this.db.q); }

  @Patch('settings') @Allow(...STAFF) @Needs('settings:write')
  @Doc({ summary: 'Change settings', details: 'Send only what changes. The outer radius must stay larger than the inner one.', returns: SettingsDto, errors: ['validation'] })
  update(@Me() me: Actor, @Body() b: SettingsEditDto) {
    return this.db.tx(async (tx) => {
      // One change at a time, so two changes of one radius each cannot leave the pair wrong.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('app_settings'))`);
      const before = await readSettings(tx);
      const changed = (Object.keys(b) as (keyof Settings)[]).filter((k) => b[k] !== undefined && b[k] !== before[k]);
      const after = { ...before, ...Object.fromEntries(changed.map((k) => [k, b[k]])) } as Settings;
      if (!changed.length) return after;
      if (after.outerRadiusM <= after.innerRadiusM) throw new AppError('validation', [{ field: 'outerRadiusM', problem: 'Must be larger than the inner radius' }]);
      for (const key of changed) {
        const row = { value: after[key], updatedBy: me.id, updatedAt: sql`now()` };
        await tx.insert(appSettings).values({ key, ...row }).onConflictDoUpdate({ target: appSettings.key, set: row });
      }
      await logActivity(tx, me.id, 'settings_changed', 'settings', 'app', Object.fromEntries(changed.map((k) => [k, { from: before[k], to: after[k] }])));
      return after;
    });
  }

  @Get('support') @AllowPending(...userRole.enumValues)
  @Doc({ summary: 'What every app needs to know: how to reach support, and how often a stop may be tried', returns: SupportDto })
  async support() {
    const { supportPhone, supportEmail, maxAttempts } = await readSettings(this.db.q);
    return { supportPhone, supportEmail, maxAttempts };
  }
}
