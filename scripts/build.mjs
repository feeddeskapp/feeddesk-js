import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, i18nDir as i18nSrc } from './gen-locales.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const CORE_BUDGET = 35 * 1024;
const TOTAL_BUDGET = 100 * 1024;

rmSync(dist, { recursive: true, force: true });
const codes = generate();

const common = {
  bundle: true,
  minify: true,
  sourcemap: true,
  target: 'es2019',
  legalComments: 'none',
  logLevel: 'warning',
};

await build({
  ...common,
  entryPoints: [join(root, 'src/entries/script.ts')],
  outfile: join(dist, 'feeddesk.js'),
  format: 'iife',
});

await build({
  ...common,
  entryPoints: [join(root, 'src/entries/screenshot-global.ts')],
  outfile: join(dist, 'feeddesk-screenshot.js'),
  format: 'iife',
});

await build({
  ...common,
  entryPoints: [join(root, 'src/entries/chat-global.ts')],
  outfile: join(dist, 'feeddesk-chat.js'),
  format: 'iife',
});

await build({
  ...common,
  entryPoints: [join(root, 'src/entries/retention-global.ts')],
  outfile: join(dist, 'feeddesk-retention.js'),
  format: 'iife',
});

await build({
  ...common,
  entryPoints: [join(root, 'src/entries/support-global.ts')],
  outfile: join(dist, 'feeddesk-support.js'),
  format: 'iife',
});

await build({
  ...common,
  minify: false,
  entryPoints: [join(root, 'src/index.ts')],
  outdir: join(dist, 'esm'),
  format: 'esm',
  splitting: true,
  chunkNames: 'chunks/[name]-[hash]',
  external: ['modern-screenshot', 'socket.io-client'],
});

await build({
  ...common,
  minify: false,
  entryPoints: [join(root, 'src/index.ts')],
  outfile: join(dist, 'cjs/index.cjs'),
  format: 'cjs',
  external: ['modern-screenshot', 'socket.io-client'],
});

mkdirSync(join(dist, 'i18n'), { recursive: true });
for (const code of codes) {
  const data = JSON.parse(readFileSync(join(i18nSrc, `${code}.json`), 'utf8'));
  writeFileSync(join(dist, 'i18n', `${code}.json`), JSON.stringify(data));
}

execFileSync(join(root, 'node_modules/.bin/tsc'), ['-p', join(root, 'tsconfig.build.json')], { stdio: 'inherit' });

const gz = (file) => gzipSync(readFileSync(file), { level: 9 }).length;
const kb = (n) => `${(n / 1024).toFixed(2)} KB`;
const row = (label, file) => {
  const raw = statSync(file).size;
  const g = gz(file);
  console.log(`  ${label.padEnd(36)} ${kb(raw).padStart(10)}  gzip ${kb(g).padStart(9)}`);
  return g;
};

console.log('\nFeedDesk web SDK build');
const core = row('dist/feeddesk.js (core)', join(dist, 'feeddesk.js'));
const shot = row('dist/feeddesk-screenshot.js (lazy)', join(dist, 'feeddesk-screenshot.js'));
const chat = row('dist/feeddesk-chat.js (lazy)', join(dist, 'feeddesk-chat.js'));
const retention = row('dist/feeddesk-retention.js (lazy)', join(dist, 'feeddesk-retention.js'));
const support = row('dist/feeddesk-support.js (lazy)', join(dist, 'feeddesk-support.js'));
let largestLocale = 0;
for (const f of readdirSync(join(dist, 'i18n'))) {
  largestLocale = Math.max(largestLocale, row(`dist/i18n/${f}`, join(dist, 'i18n', f)));
}
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
for (const f of walk(join(dist, 'esm')).filter((f) => f.endsWith('.js'))) row(relative(root, f), f);
row('dist/cjs/index.cjs', join(dist, 'cjs/index.cjs'));

const total = core + shot + chat + retention + support + largestLocale;
console.log(`\n  core gzip  ${kb(core)} / budget ${kb(CORE_BUDGET)}`);
console.log(`  chat gzip  ${kb(chat)} (lazy)`);
console.log(`  retention gzip  ${kb(retention)} (lazy)`);
console.log(`  support gzip  ${kb(support)} (lazy)`);
console.log(`  total gzip ${kb(total)} (core + screenshot + chat + retention + support + one locale) / budget ${kb(TOTAL_BUDGET)}\n`);
if (core > CORE_BUDGET || total >= TOTAL_BUDGET) {
  console.error('Size budget exceeded');
  process.exit(1);
}
