// pnpm says nothing when the download of a system file (an "optional" package) fails: it only notes it in node_modules/.modules.yaml.
// This finds such files for this computer, so that the reason is named before the web app fails with "Cannot find module".
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function missingPackages(root = '.', platform = process.platform, arch = process.arch) {
  const notes = join(root, 'node_modules', '.modules.yaml');
  if (platform !== 'win32' || !existsSync(notes)) return [];
  const skipped = readFileSync(notes, 'utf8').split(/^skipped:/m)[1]?.split(/^\S/m)[0] ?? '';
  return [...skipped.matchAll(/- ['"]?((?:@[^/\s]+\/)?[^@'"\s]+)@/g)].map((m) => m[1]).filter((name) => name.includes(`${platform}-${arch}`) && !existsSync(join(root, 'node_modules', name)));
}
