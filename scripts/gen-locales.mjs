import { existsSync, readdirSync, writeFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const monorepoI18nDir = join(root, '..', 'shared', 'i18n');
export const i18nDir = existsSync(monorepoI18nDir) ? monorepoI18nDir : join(root, 'i18n');
const outDir = join(root, 'src', 'generated');

export function listLocales() {
  return readdirSync(i18nDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -5))
    .sort();
}

export function generate() {
  const codes = listLocales();
  rmSync(join(outDir, 'i18n'), { recursive: true, force: true });
  mkdirSync(join(outDir, 'i18n'), { recursive: true });
  for (const c of codes) {
    const data = JSON.parse(readFileSync(join(i18nDir, `${c}.json`), 'utf8'));
    writeFileSync(join(outDir, 'i18n', `${c}.json`), JSON.stringify(data, null, 2));
  }
  writeFileSync(
    join(outDir, 'locale-list.ts'),
    `export const AVAILABLE_LOCALES: readonly string[] = ${JSON.stringify(codes)};\n`,
  );
  const lazy = codes.filter((c) => c !== 'tr');
  const entries = lazy
    .map((c) => `  ${JSON.stringify(c)}: () => import('./i18n/${c}.json'),`)
    .join('\n');
  writeFileSync(
    join(outDir, 'locale-imports.ts'),
    `import type { Messages } from '../i18n/types';\n\nexport const LOCALE_IMPORTERS: Record<string, () => Promise<{ default: Messages }>> = {\n${entries}\n};\n`,
  );
  return codes;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const codes = generate();
  console.log(`locales: ${codes.join(', ')}`);
}
