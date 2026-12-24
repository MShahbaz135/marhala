// Removes the files of the first version (the three old styles of the tracking page) that the new version replaces, and nothing else.
// The first version stays in Git on the branch `main`. When all computers have the new version, delete this file.
import { existsSync, rmdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const FILES = [
  'apps/api/src/orders/labels.ts',
  'apps/web/e2e/tracking.spec.ts',
  'apps/web/src/app/[locale]/login/page.tsx',
  'apps/web/src/app/[locale]/tracking/page.tsx',
  'apps/web/src/components/live-map.tsx',
  'apps/web/src/components/login.tsx',
  'apps/web/src/components/parts.tsx',
  'apps/web/src/components/tracking.tsx',
  'apps/web/src/lib/theme.ts',
  'apps/web/src/lib/trips.ts',
  'apps/web/src/lib/use-live.ts',
  'apps/web/src/messages/ar.ts',
  'apps/web/src/messages/en.ts',
  'apps/web/src/styles/lanes.tsx',
  'apps/web/src/styles/sign.tsx',
  'apps/web/src/styles/waybill.tsx',
  'packages/brand/src/themes.ts',
];
const root = new URL('..', import.meta.url), path = (f) => fileURLToPath(new URL(f.replaceAll('[', '%5B').replaceAll(']', '%5D'), root));
export const oldFiles = () => FILES.filter((f) => existsSync(path(f)));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const found = oldFiles();
  for (const f of found) { rmSync(path(f)); console.log(`Removed ${f}`); try { rmdirSync(dirname(path(f))); } catch { /* the folder has other files */ } }
  if (found.length) rmSync(path('apps/web/.next'), { recursive: true, force: true }); // only a cache
  console.log(found.length ? 'The old version is gone. Now run: pnpm install' : 'There is nothing to remove.');
}
