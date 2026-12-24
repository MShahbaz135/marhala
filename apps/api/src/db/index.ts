import { Global, Injectable, Module, OnApplicationShutdown } from '@nestjs/common';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Redis } from 'ioredis';
import { Pool, types } from 'pg';
import { config } from '../config';
import * as schema from './schema';

types.setTypeParser(20, Number); // bigint: halalas and numbers stay far below 2^53

export type Database = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

@Injectable()
export class Db implements OnApplicationShutdown {
  readonly pool: Pool;
  readonly q: Database;
  readonly redis: Redis;
  constructor() {
    this.pool = new Pool({ connectionString: config.DATABASE_URL, max: Number(process.env.DB_POOL ?? 10) });
    this.q = drizzle(this.pool, { schema });
    this.redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
  }
  tx<T>(work: (tx: Tx) => Promise<T>): Promise<T> { return this.q.transaction(work); }
  async onApplicationShutdown() { await this.pool.end(); this.redis.disconnect(); }
}

@Global()
@Module({ providers: [Db], exports: [Db] })
export class DbModule {}
