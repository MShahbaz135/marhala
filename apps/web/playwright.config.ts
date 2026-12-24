import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
if (existsSync('../../.env')) process.loadEnvFile('../../.env');
const base = process.env.TEST_DATABASE_URL ?? 'postgres://freight:freight@localhost:5440/freight_test';
const redis = process.env.TEST_REDIS_URL ?? 'redis://localhost:6390/9';
/** The browser tests have their own ports, database, Redis number and brand, so your open work is never touched. */
const env = {
  ...process.env as Record<string, string>, APP_ENV: 'local', PORT: '4100', DATABASE_URL: base.replace(/\/[^/]+$/, '/freight_e2e_test'), REDIS_URL: redis.replace(/\/\d+$/, '/7'), WEB_ORIGIN: 'http://localhost:3100', STORAGE_DIR: './storage-test',
  BRAND: 'zephyr', NEXT_DIST: '.next-e2e', NEXT_PUBLIC_API_URL: 'http://localhost:4100',
};
export default defineConfig({
  testDir: 'e2e', workers: 1, timeout: 45_000, expect: { timeout: 8000 }, reporter: [['list']], outputDir: 'test-results',
  use: { launchOptions: { executablePath: process.env.CHROME_PATH || undefined }, baseURL: 'http://localhost:3100', viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure', locale: 'en-GB', timezoneId: 'America/New_York' }, // another time zone on purpose: the page must show Saudi time
  webServer: [
    { command: 'node dist/db/setup.js --reset && node dist/db/seed.js && node dist/main.js', cwd: '../api', env, url: 'http://localhost:4100/v1/health', timeout: 60_000, reuseExistingServer: false },
    { command: 'node dist/worker.js', cwd: '../api', env, wait: { stdout: /GPS worker is running/ }, timeout: 30_000 },
    { command: 'npx next build && npx next start -p 3100', env, url: 'http://localhost:3100/en/login', timeout: 180_000, reuseExistingServer: false },
  ],
});
