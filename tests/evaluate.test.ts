import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const source = fileURLToPath(new URL('../', import.meta.url));
let workspace: string;

function evaluate(...args: string[]) {
  return spawnSync(process.execPath, ['tools/evaluate.mjs', ...args], {
    cwd: workspace,
    encoding: 'utf8',
  });
}

beforeEach(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'subtext-evaluation-'));
  await Promise.all([
    mkdir(join(workspace, 'data/eval/authored'), { recursive: true }),
    mkdir(join(workspace, 'data/eval/independent'), { recursive: true }),
    mkdir(join(workspace, 'tools')),
    mkdir(join(workspace, 'src')),
    mkdir(join(workspace, 'docs')),
  ]);
  await Promise.all([
    cp(join(source, 'tools/evaluate.mjs'), join(workspace, 'tools/evaluate.mjs')),
    ...['en.jsonl', 'ja.jsonl'].map((file) => cp(
      join(source, 'data/eval/authored', file), join(workspace, 'data/eval/authored', file),
    )),
    cp(join(source, 'data/eval/precision-baseline.json'), join(workspace, 'data/eval/precision-baseline.json')),
    cp(join(source, 'src/rules'), join(workspace, 'src/rules'), { recursive: true }),
    symlink(join(source, 'node_modules'), join(workspace, 'node_modules'), 'junction'),
    writeFile(join(workspace, 'docs/EVALUATION.md'), '<!-- evaluation:start -->\n<!-- evaluation:end -->\n'),
  ]);
});

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true });
});

async function writeCorpus(name: string, english = 'Thanks everyone.') {
  const directory = join(workspace, 'data/eval', name);
  await mkdir(directory, { recursive: true });
  const examples = { en: english, ja: '今日は会議がありました。' };
  await Promise.all(Object.entries(examples).map(([lang, text]) => {
    const row = { id: `${name}-${lang}-01`, text, lang, pins: [] };
    return writeFile(join(directory, `${lang}.jsonl`), JSON.stringify(row) + '\n');
  }));
}

describe('evaluation corpora', () => {
  it('counts the authored corpus and omits incomplete corpus directories', async () => {
    const authoredCounts = await Promise.all(['en.jsonl', 'ja.jsonl'].map(async (file) => {
      const contents = await readFile(join(workspace, 'data/eval/authored', file), 'utf8');
      return contents.trimEnd().split('\n').length;
    }));
    const report = evaluate();
    expect(report.status, report.stderr).toBe(0);
    expect(report.stdout).toContain(`Authored typed text · ${authoredCounts[0] + authoredCounts[1]} labelled sentences`);
    expect(report.stdout).not.toContain('Independent typed text');
    expect(report.stdout).toContain('Authored on-device speech recognition** is unmeasured.');
    expect(report.stdout).not.toContain('Independent on-device speech recognition');
  }, 30_000);

  it('discovers bilingual corpora and keeps the historical table order', async () => {
    const incomplete = join(workspace, 'data/eval', 'incomplete');
    await mkdir(incomplete);
    await writeFile(join(incomplete, 'en.jsonl'), 'Incomplete directories do not contain a dataset.\n');
    await Promise.all(['probe-c', 'archive', 'probe-a', 'independent', 'probe-b'].map((name) => writeCorpus(name)));

    const report = evaluate();
    expect(report.status, report.stderr).toBe(0);
    const headings = [...report.stdout.matchAll(/^\*\*([^*]+) typed text · /gm)].map((match) => match[1]);
    expect(headings).toEqual(['Authored', 'Independent', 'Probe A', 'Archive', 'Probe B', 'Probe C']);
    expect(report.stdout).toContain('**Probe A on-device speech recognition** is unmeasured.');
  }, 30_000);

  it('keeps the authored precision gate separate from independent scores', async () => {
    const baseline = join(workspace, 'data/eval/precision-baseline.json');
    const previous = await readFile(baseline, 'utf8');
    // The English example intentionally has no label for the extracted request.
    await writeCorpus('independent', 'Could you send the agenda?');
    const report = evaluate('--write-readme', '--write-baseline');
    expect(report.status, report.stderr).toBe(0);
    expect(report.stdout).toContain('Independent typed text · 2 labelled sentences');
    expect(report.stdout).toContain('| `request` | 0.0% / — | — / — | 0.0% / — |');
    expect(await readFile(baseline, 'utf8')).toBe(previous);
    const check = evaluate('--check-readme', '--baseline', baseline);
    expect(check.status, check.stderr).toBe(0);

    const authored = join(workspace, 'data/eval/authored/en.jsonl');
    const rows = (await readFile(authored, 'utf8')).trimEnd().split('\n');
    const first = JSON.parse(rows[0]);
    first.pins = first.pins.filter((pin: { kind: string }) => pin.kind !== 'request');
    rows[0] = JSON.stringify(first);
    await writeFile(authored, rows.join('\n') + '\n');

    const regression = evaluate('--check-readme');
    expect(regression.status).toBe(1);
    expect(regression.stderr).toContain('Precision dropped relative to');
    expect(regression.stderr).toContain('en / request');
  }, 30_000);
});
