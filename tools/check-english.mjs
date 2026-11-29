import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const japanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const contentDirectories = ['src/i18n/', 'src/rules/ja/', 'src/demo/', 'data/'];
const contentFiles = new Set([
  // Design references and English documents quoting Japanese examples.
  'docs/design/v3/live.ja.html',
  'docs/design/v8/live.html',
  'docs/SPEC.md',
  'docs/REVIEW_V3.md',
  'docs/REVIEW_V3_1.md',
  'docs/REVIEW_V7.md',
  'docs/ALGORITHM.md',
  'docs/THEORY.md',
  'docs/design/system/project/tokens.json',
  'docs/design/system/project/components/Explanation/preview.html',
  'docs/design/README.md',
  'docs/design/v3/README.md',
  // Japanese input handling and fictional diagnostic fixtures.
  'src/ai/redaction.ts',
  'src/dict/index.ts',
  'src/intent/index.ts',
  'src/meeting/index.ts',
  'src/rules/index.ts',
  'src/rules/ledger.ts',
  'src/rules/normalize.ts',
  'src/ui/message-analysis.ts',
  'src/ui/pin-value.ts',
  'tools/check-live-layout.mjs',
  'tools/day1-checks/src/pins.ts',
  'tools/evaluate.mjs',
]);

const names = new Set(execFileSync('git', [
  'ls-files', '-z', '--cached', '--others', '--exclude-standard',
], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean));

const decoder = new TextDecoder('utf-8', { fatal: true });
let failures = 0;
for (const name of [...names].sort()) {
  if (contentDirectories.some((prefix) => name.startsWith(prefix))
      || contentFiles.has(name)
      || /^docs\/design\/[^/]+\.dc\.html$/.test(name)
      || /(?:^tests\/.*\.[cm]?[jt]sx?$|\.(?:test|spec)\.[cm]?[jt]sx?$)/.test(name)) {
    continue;
  }
  const bytes = await readFile(resolve(root, name)).catch((error) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (!bytes || bytes.includes(0)) continue;
  let content;
  try {
    content = decoder.decode(bytes);
  } catch (error) {
    if (error instanceof TypeError) continue; // Binary asset.
    throw error;
  }
  for (const [index, line] of content.split(/\r?\n/).entries()) {
    if (!japanese.test(line)) continue;
    console.error(`${name}:${index + 1}: Japanese text outside the English-first allowlist`);
    failures++;
  }
}

if (failures > 0) process.exitCode = 1;
else console.log('English-first check passed.');
