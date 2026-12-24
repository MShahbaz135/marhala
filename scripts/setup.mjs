// Prepares this computer: settings, PostgreSQL and Redis, build, tables, demo data. It is safe to run again: it never deletes data.
// `pnpm dev` runs it too (--dev), so a missing piece is repaired before anything starts. --services only starts the databases, --stop stops them.
import { execSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, statfsSync } from 'node:fs';
import { connect } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { missingPackages } from './missing-packages.mjs';
import { oldFiles } from './remove-old-version.mjs';
import { findPostgres, hasLocalData, startPostgres, startRedis, stopServices } from './local-services.mjs';

const dev = process.argv.includes('--dev');
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const stop = (...lines) => { console.error(`\n[X] ${lines.join('\n    ')}\n`); process.exit(1); };
const run = (command, problem) => { console.log(`\n> ${command}`); try { execSync(command, { stdio: 'inherit' }); } catch { stop(problem, 'The reason is in the lines above.'); } };
const docker = (args, stdio = 'ignore') => spawnSync('docker', args, { stdio, timeout: stdio === 'ignore' ? 15_000 : undefined, windowsHide: true });
const answers = (url) => new Promise((done) => { const { hostname, port } = new URL(url); const s = connect({ host: hostname, port: Number(port), timeout: 1500 }); const end = (ok) => { s.destroy(); done(ok); }; s.on('connect', () => end(true)).on('error', () => end(false)).on('timeout', () => end(false)); });

if (Number(process.versions.node.split('.')[0]) < 22) stop(`This project needs Node.js 22 or newer. You have ${process.versions.node}.`, 'Install it from https://nodejs.org, open a new window and run this again.');
if (oldFiles().length) stop('Files of the old version are still here, and they clash with the new pages. Run:  pnpm remove:old', 'They stay in Git on the branch main.');
if (!existsSync('apps/api/node_modules') || !existsSync('apps/web/node_modules') || !existsSync('apps/mobile/node_modules')) stop('The packages are not installed. Run:  pnpm install');
const missing = missingPackages();
if (missing.length) stop(`pnpm could not download these Windows files: ${missing.join(', ')}`, 'Check the internet connection and the free disk space, then run:', '  Remove-Item -Recurse -Force node_modules', '  pnpm install');
if (!existsSync('.env')) { copyFileSync('.env.example', '.env'); console.log('Created .env'); }
process.loadEnvFile('.env');

const { DATABASE_URL, REDIS_URL } = process.env;
if (!DATABASE_URL || !REDIS_URL) stop('DATABASE_URL or REDIS_URL is missing in .env. Copy them from .env.example.');
const ready = async () => (await answers(DATABASE_URL)) && (await answers(REDIS_URL));
if (process.argv.includes('--stop')) {
  await stopServices(process.env);
  if (!hasLocalData()) docker(['compose', 'stop'], 'inherit');
  console.log('PostgreSQL and Redis are stopped. Your data stays.');
  process.exit(0);
}
if (!(await ready())) await startDatabases();
if (process.argv.includes('--services')) process.exit(0);

async function startDatabases() {
  // Once this project has its own data folder, stay with it. Otherwise your data would change with Docker on or off.
  const dockerOn = !hasLocalData() && docker(['info']).status === 0;
  if (dockerOn) {
    console.log('Starting PostgreSQL and Redis in Docker. The first time, Docker downloads them (about 150 MB)…');
    if (docker(['compose', 'up', '-d', '--wait'], 'inherit').status !== 0) stop('Docker could not start PostgreSQL and Redis. The reason is in the lines above.', '"port is already allocated" means that another program uses port 5440 or 6390.', diskNote());
  } else {
    if (!hasLocalData() && !findPostgres()) stop('The PostgreSQL programs are missing. Do one of these and run this again:', 'a) Run:  pnpm install', 'b) Install PostgreSQL 16 or newer: https://www.postgresql.org/download', 'c) Start Docker Desktop.');
    if (!(await answers(DATABASE_URL))) { console.log('Starting PostgreSQL (without Docker)…'); const problem = startPostgres(DATABASE_URL); if (problem) stop(...problem); }
    if (!(await answers(REDIS_URL))) { console.log('Starting the small local Redis…'); startRedis(REDIS_URL); }
  }
  for (let i = 0; i < 15 && !(await ready()); i++) await wait(1000);
  if (!(await ready())) stop('PostgreSQL or Redis started, but does not answer at the address in .env.', 'Compare .env with .env.example.');
}
/** Docker fails with strange messages when the disk is almost full, so say how much is left. */
function diskNote() {
  const disk = process.platform === 'win32' ? `${process.env.SystemDrive ?? 'C:'}\\` : '/';
  const { bavail, bsize } = statfsSync(disk), free = (bavail * bsize) / 1024 ** 3;
  return `Free space on ${disk} is ${free.toFixed(1)} GB.${free < 10 ? ' That is low for Docker. Free some space first.' : ''}`;
}

const built = ['apps/api/dist/main.js', 'apps/api/dist/db/setup.js', 'packages/brand/dist/index.js', 'packages/map-data/dist/index.js'].every((f) => existsSync(f));
// In dev mode the API is built again by its own watcher, so an existing build is good enough to start.
run(dev && built ? 'pnpm build:packages' : 'pnpm build:api', 'The build failed.');
run('pnpm --filter @freight/api db:setup', 'The tables could not be made.');
run('pnpm --filter @freight/api db:seed', 'The demo data could not be added.');
console.log(dev ? '\nStarting. Web  http://localhost:3000     Swagger  http://localhost:4000/docs\n'
  : '\nReady. Start everything with:  pnpm dev\nMove the demo trucks with:     pnpm simulate   (in a second window)\nWeb  http://localhost:3000     Swagger  http://localhost:4000/docs');
