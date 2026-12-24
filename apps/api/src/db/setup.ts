import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { config } from '../config';
import type { Database } from './index';
import { seedReference } from './reference';

/** Creates the database when it is missing, then brings its tables up to date. `reset` deletes everything first. */
export async function setupDatabase(url = config.DATABASE_URL, reset = false) {
  const target = new URL(url);
  const name = target.pathname.slice(1);
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error(`Unsafe database name: ${name}`);
  const admin = new URL(url); admin.pathname = '/postgres';
  const server = new Client({ connectionString: admin.href });
  await server.connect();
  const found = await server.query('select 1 from pg_database where datname = $1', [name]);
  if (!found.rowCount) await server.query(`create database "${name}"`);
  await server.end();

  const client = new Client({ connectionString: url });
  await client.connect();
  if (reset) await client.query('drop schema if exists tracking cascade; drop schema if exists drizzle cascade; drop schema public cascade; create schema public;');
  await migrate(drizzle(client), { migrationsFolder: resolve(__dirname, '../../drizzle') });
  await client.query('select tracking.ensure_ping_partitions(current_date - 3, current_date + 7)');
  await seedReference(drizzle(client) as unknown as Database); // cities, reasons and price settings: every copy needs them, also a real server
  await client.end();
}

if (require.main === module) {
  setupDatabase(undefined, process.argv.includes('--reset'))
    .then(() => console.log('Database is ready.'))
    .catch((e) => { console.error(e.message); process.exit(1); });
}
