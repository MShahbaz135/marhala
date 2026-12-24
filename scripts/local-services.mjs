// PostgreSQL and Redis without Docker. PostgreSQL comes with `pnpm install` (package @embedded-postgres). Its data is in .local/postgres and
// it has its own port, so another PostgreSQL on this computer is never touched. Redis: scripts/local-redis.mjs.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join, resolve } from 'node:path';

const windows = process.platform === 'win32', exe = windows ? '.exe' : '';
const folder = resolve('.local'), data = join(folder, 'postgres'), log = join(folder, 'postgres.log');
export const hasLocalData = () => existsSync(join(data, 'PG_VERSION'));

/** The folder with initdb and pg_ctl. The version that made the data folder must also open it. */
export function findPostgres() {
  const roots = windows ? [join(process.env.ProgramFiles ?? 'C:\\Program Files', 'PostgreSQL')] : ['/usr/lib/postgresql', '/opt/homebrew/opt', '/usr/local/opt'];
  const installed = roots.filter((r) => existsSync(r)).flatMap((r) => readdirSync(r).map((name) => ({ version: Number(/(\d+)$/.exec(name)?.[1]), bin: join(r, name, 'bin') })))
    .filter((p) => p.version >= 16).sort((a, b) => b.version - a.version).map((p) => p.bin);
  const packaged = resolve(`node_modules/@embedded-postgres/${{ win32: 'windows' }[process.platform] ?? process.platform}-${process.arch}/native/bin`);
  const all = [process.env.POSTGRES_BIN, packaged, ...installed].filter((bin) => bin && existsSync(join(bin, `initdb${exe}`)) && existsSync(join(bin, `pg_ctl${exe}`)));
  if (!hasLocalData()) return all[0];
  const made = readFileSync(join(data, 'PG_VERSION'), 'utf8').trim();
  return all.find((bin) => spawnSync(join(bin, `pg_ctl${exe}`), ['--version'], { encoding: 'utf8', windowsHide: true }).stdout?.includes(` ${made}.`));
}

// PostgreSQL keeps what it gets as output, so it must not get this window's output: then this program would never end.
const quiet = { stdio: 'ignore', windowsHide: true };
const tail = (file) => existsSync(file) ? readFileSync(file, 'utf8').trim().split(/\r?\n/).slice(-6) : [];

/** Returns nothing when it worked, or the lines that explain the problem. */
export function startPostgres(url) {
  const { port, username, password } = new URL(url), bin = findPostgres();
  if (!bin) return [`The PostgreSQL programs are missing${hasLocalData() ? ', or they are not the version that made .local/postgres' : ''}. Run:  pnpm install`];
  mkdirSync(folder, { recursive: true });
  if (!hasLocalData()) {
    if (existsSync(data)) rmSync(data, { recursive: true }); // a first try that stopped half way: it has no PG_VERSION, so there is no data in it
    console.log(`Making a private database folder with ${bin} …`);
    const secret = join(folder, 'password.tmp');
    writeFileSync(secret, decodeURIComponent(password), { mode: 0o600 });
    const made = spawnSync(join(bin, `initdb${exe}`), ['-D', data, '-U', decodeURIComponent(username), `--pwfile=${secret}`, '-A', 'scram-sha-256', '-E', 'UTF8', '--locale=C'], { encoding: 'utf8', windowsHide: true });
    rmSync(secret);
    if (made.status !== 0) {
      if (existsSync(data)) rmSync(data, { recursive: true });
      if (made.status === 0xC0000135) return ['Windows is missing a system file that PostgreSQL needs (VCRUNTIME140.dll).', 'Install "Visual C++ Redistributable x64" from Microsoft: https://aka.ms/vs/17/release/vc_redist.x64.exe  Then run this again.'];
      return ['PostgreSQL could not make its data folder:', ...(made.stderr || made.error?.message || '').trim().split(/\r?\n/).slice(-6), `Exit code ${made.status}`];
    }
    appendFileSync(join(data, 'postgresql.conf'), `\n# Added by scripts/local-services.mjs\nlisten_addresses = 'localhost'\ntimezone = 'UTC'\n${windows ? '' : "unix_socket_directories = ''\n"}`);
  }
  const started = spawnSync(join(bin, `pg_ctl${exe}`), ['start', '-w', '-t', '60', '-D', data, '-l', log, '-o', `-p ${port || 5432}`], quiet);
  return started.status === 0 ? undefined : ['PostgreSQL did not start. Its last messages:', ...tail(log), `All messages: ${log}`];
}
export function startRedis(url) {
  spawn(process.execPath, [resolve('scripts/local-redis.mjs'), new URL(url).port || '6379'], { detached: true, ...quiet }).unref();
}
export async function stopServices({ REDIS_URL }) {
  const bin = hasLocalData() && findPostgres();
  if (bin) spawnSync(join(bin, `pg_ctl${exe}`), ['stop', '-w', '-m', 'fast', '-D', data], quiet);
  await new Promise((done) => { const s = connect(Number(new URL(REDIS_URL).port), '127.0.0.1', () => s.write('SHUTDOWN\r\n')); s.on('error', done).on('close', done).resume(); });
}
