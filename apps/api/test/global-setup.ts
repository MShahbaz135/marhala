import { Redis } from 'ioredis';
import { existsSync } from 'node:fs';
if (existsSync('../../.env')) process.loadEnvFile('../../.env');
// Tests use their own database and their own Redis number. They never touch the data you work with.
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://freight:freight@localhost:5440/freight_test';
const REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6390/9';

export default async function setup() {
  if (!new URL(DATABASE_URL).pathname.endsWith('_test')) throw new Error('The test database name must end with _test, because its data is deleted.');
  Object.assign(process.env, { APP_ENV: 'test', DATABASE_URL, REDIS_URL, STORAGE_DIR: './storage-test', WORKER_PAUSE_MS: '0' });
  const { setupDatabase } = await import('../src/db/setup.js');
  await setupDatabase(DATABASE_URL, true);
  const redis = new Redis(REDIS_URL);
  await redis.flushdb();
  redis.disconnect();
}
