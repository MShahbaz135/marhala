import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

for (const file of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
  if (existsSync(file)) { process.loadEnvFile(file); break; }
}

const Env = z.object({
  APP_ENV: z.enum(['local', 'test', 'production']).default('local'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().default('postgres://freight:freight@localhost:5440/freight'),
  REDIS_URL: z.string().default('redis://localhost:6390/0'),
  JWT_SECRET: z.string().min(32).default('local-only-secret-change-me-before-production'),
  WEB_ORIGIN: z.string().default('http://localhost:3000,http://localhost:8090') /* the web app, and the mobile app opened in a browser while developing */,
  STORAGE_DIR: z.string().default('./storage'),
  MESSAGE_SENDER: z.enum(['dummy']).default('dummy'),
  PING_RETENTION_DAYS: z.coerce.number().default(90),
  WORKER_PAUSE_MS: z.coerce.number().default(100),
});
export type Config = z.infer<typeof Env>;

const isLocal = (url: string) => ['localhost', '127.0.0.1', '[::1]', 'postgres', 'redis'].includes(new URL(url).hostname);

/** Reads the settings and refuses unsafe ones, so a mistake stops the program at once. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const config = Env.parse(env);
  if (config.APP_ENV === 'production') {
    if (config.MESSAGE_SENDER === 'dummy') throw new Error('Production cannot start with the dummy SMS and email sender.');
    if (config.JWT_SECRET.startsWith('local-only')) throw new Error('Production needs its own JWT_SECRET.');
  } else if (!isLocal(config.DATABASE_URL) || !isLocal(config.REDIS_URL)) {
    throw new Error('Local and test runs may only use a database and Redis on this computer.');
  }
  return config;
}
export const config = loadConfig();
