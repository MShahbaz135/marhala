import { Injectable, Logger } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { config } from '../config';
import { Db } from '../db';

/** Once a day: makes tomorrow's partitions and moves days older than 90 days to compressed files. */
@Injectable()
export class RetentionJob {
  private log = new Logger('Retention');
  constructor(private db: Db) {}

  async run(today = new Date()): Promise<{ archived: string[] }> {
    await this.db.pool.query('select tracking.ensure_ping_partitions(current_date, current_date + 7)');
    const limit = new Date(today.getTime() - config.PING_RETENTION_DAYS * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '');
    const { rows } = await this.db.pool.query<{ name: string }>(`select c.relname as name from pg_inherits i join pg_class c on c.oid = i.inhrelid where i.inhparent = 'tracking.pings'::regclass and c.relname ~ '^pings_\\d{8}$' order by 1`);
    const archived: string[] = [];
    for (const { name } of rows.filter((r) => r.name.slice(6) < limit)) {
      const data = await this.db.pool.query({ text: `select order_id, recorded_at, lat, lng, speed_kmh, heading, accuracy_m, suspicious from tracking."${name}" order by order_id, recorded_at`, rowMode: 'array' });
      const folder = resolve(config.STORAGE_DIR, 'archive');
      await mkdir(folder, { recursive: true });
      const csv = ['order_id,recorded_at,lat,lng,speed_kmh,heading,accuracy_m,suspicious', ...data.rows.map((r: unknown[]) => r.map((v) => v instanceof Date ? v.toISOString() : v ?? '').join(','))].join('\n');
      await writeFile(join(folder, `${name}.csv.gz`), await promisify(gzip)(csv));
      await this.db.pool.query(`drop table tracking."${name}"`); // only after the file is written
      archived.push(name);
    }
    if (archived.length) this.log.log(`Archived ${archived.length} days`);
    return { archived };
  }
}
