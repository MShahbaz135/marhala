// The design rule in docs/DESIGN.md, checked by a program. Only packages/brand may hold colours, fonts and sizes.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const RULES = [
  [/#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b(?![\w-])/gi, 'a colour'],
  [/\b(?:rgba?|hsla?|oklch)\(/gi, 'a colour'],
  [/font-?family\s*[:=]\s*['"{]?\s*(?!theme|var|inherit|font|FONT)[A-Z'"]/g, 'a font'],
  [/font-?size\s*:\s*['"]?\d/gi, 'a font size'],
  [/\btext-\[\d/g, 'a font size'],
  [/\b(?:rounded|shadow|bg|text|border|fill|stroke)-\[(?!var|--)/g, 'a value outside the theme'],
  [/\b(?:text|bg|border|ring|fill|stroke|from|to|via)-(?:red|blue|green|gray|slate|zinc|neutral|stone|amber|orange|yellow|purple|violet|indigo|sky|cyan|teal|emerald|lime|pink|rose|fuchsia)-\d{2,3}\b/g, 'a colour outside the theme'],
  [/\b(?:ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r)-(?:\d|auto|\[)/g, 'left/right: use start/end (ms, me, ps, pe, start, end)'],
  [/\btext-(?:left|right)\b/g, 'left/right: use text-start / text-end'],
  [/\buppercase\b/g, 'ALL CAPS'],
];
const files = (dir) => readdirSync(dir).flatMap((f) => {
  if (['node_modules', 'dist', '.next', 'e2e', 'test', 'ios', 'android', '.expo'].includes(f) || f.startsWith('.')) return [];
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css|mjs)$/.test(f) ? [p] : [];
});
let faults = 0;
for (const app of process.argv.slice(2).length ? process.argv.slice(2) : ['apps/web/src', 'apps/mobile/src']) {
  let list = [];
  try { list = files(join(root, app)); } catch { continue; }
  for (const f of list) readFileSync(f, 'utf8').split('\n').forEach((line, n) => {
    if (line.includes('design-ok')) return; // a written exception, with its reason on the same line
    for (const [rule, what] of RULES) for (const m of line.matchAll(rule)) { faults++; console.log(`${relative(root, f)}:${n + 1}  ${what}: ${m[0]}`); }
  });
}
console.log(faults ? `\n${faults} places break the design rule (docs/DESIGN.md).` : 'The design rule is kept.');
process.exit(faults ? 1 : 0);
