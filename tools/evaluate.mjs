import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const corpus = resolve(root, 'data/eval');
const readmePath = resolve(root, 'docs/EVALUATION.md');
const baselinePath = resolve(corpus, 'precision-baseline.json');
const languages = ['en', 'ja'];
const sections = [...languages, 'all'];
const priorityCorpora = ['authored', 'independent', 'probe-a'];
const kinds = ['request', 'deadline', 'number', 'name', 'condition', 'correction', 'question_to_me'];
const context = {
  en: { ownName: 'Mika', registeredNames: ['Mika', 'Rin', 'Avery'] },
  ja: { ownName: '鈴木', registeredNames: ['鈴木', '田中', '佐藤'] },
};
const slotChecks = {
  due: (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value),
  dueText: (value) => typeof value === 'string' && value.length > 0,
  clock: (value) => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value),
  numbers: (value) => Array.isArray(value) && value.length > 0 && value.every(Number.isFinite),
  negated: (value) => typeof value === 'boolean',
  who: (value) => typeof value === 'string' && value.length > 0,
  what: (value) => typeof value === 'string' && value.length > 0,
  condition: (value) => typeof value === 'string' && value.length > 0,
  previous: (value) => typeof value === 'string' && value.length > 0,
};

function readOptions() {
  const { values } = parseArgs({
    options: {
      speech: { type: 'string' },
      'independent-speech': { type: 'string' },
      baseline: { type: 'string' },
      'write-readme': { type: 'boolean' },
      'check-readme': { type: 'boolean' },
      'write-baseline': { type: 'boolean' },
    },
  });
  if (values['check-readme'] && (values['write-readme'] || values['write-baseline'])) {
    throw new Error('Use check mode separately from write mode.');
  }
  if (values.baseline && !values['check-readme']) {
    throw new Error('An additional baseline requires --check-readme.');
  }
  return values;
}

async function readJsonl(path, optional = false) {
  let contents;
  try {
    contents = await readFile(path, 'utf8');
  } catch (error) {
    if (optional && error.code === 'ENOENT') return null;
    throw error;
  }
  const text = contents.trimEnd();
  if (!text) return [];
  return text.split(/\r?\n/).map((line, index) => {
    try {
      return JSON.parse(line);
    } catch {
      throw new Error(`Invalid JSONL at ${path}:${index + 1}`);
    }
  });
}

function validLabel(label) {
  return label && kinds.includes(label.kind) && Object.entries(label).every(([key, value]) =>
    key === 'kind' || (Object.hasOwn(slotChecks, key) && slotChecks[key](value)),
  );
}

async function corpusNames() {
  const folders = (await readdir(corpus, { withFileTypes: true })).filter((entry) => entry.isDirectory());
  const paired = await Promise.all(folders.map(async ({ name }) => {
    const entries = await readdir(resolve(corpus, name), { withFileTypes: true });
    const files = new Set(entries.filter((entry) => entry.isFile()).map(({ name }) => name));
    return languages.every((lang) => files.has(`${lang}.jsonl`)) ? name : undefined;
  }));
  const names = paired.filter(Boolean);
  if (!names.includes('authored')) throw new Error('Authored evaluation requires en.jsonl and ja.jsonl.');
  return [
    ...priorityCorpora.filter((name) => names.includes(name)),
    ...names.filter((name) => !priorityCorpora.includes(name)).sort(),
  ];
}

async function readFixtures(directory, lang, name) {
  const path = resolve(directory, `${lang}.jsonl`);
  const rows = await readJsonl(path);
  const authored = name === 'authored';
  if (authored && rows.length < 50) throw new Error(`Expected at least 50 authored ${lang} fixtures.`);
  const prefix = authored ? '' : `${name}-`;
  for (const [index, row] of rows.entries()) {
    const id = `${prefix}${lang}-${String(index + 1).padStart(2, '0')}`;
    if (
      row?.id !== id || row.lang !== lang || typeof row.text !== 'string' ||
      !row.text.trim() || !Array.isArray(row.pins) || !row.pins.every(validLabel)
    ) {
      throw new Error(`Invalid fixture ${id}.`);
    }
  }
  return rows;
}

async function readSpeech(directory, path, fixtures) {
  const rows = await readJsonl(path ? resolve(path) : resolve(directory, 'speech.jsonl'), !path);
  if (!rows) return null;
  if (!fixtures.length) throw new Error(`Speech results require labelled fixtures in ${directory}.`);
  const ids = new Set(fixtures.map(({ id }) => id));
  const speech = new Map();
  for (const [index, row] of rows.entries()) {
    if (!ids.has(row?.id) || speech.has(row.id) || typeof row.text !== 'string') {
      throw new Error(`Invalid or duplicate speech result on line ${index + 1}.`);
    }
    speech.set(row.id, row.text);
  }
  if (speech.size !== fixtures.length) {
    throw new Error('Speech input must include every fixture ID. Use empty text for failed recognition.');
  }
  return speech;
}

async function readDataset(name, speechPath) {
  const directory = resolve(corpus, name);
  const fixtures = (await Promise.all(languages.map((lang) => readFixtures(directory, lang, name)))).flat();
  const speech = await readSpeech(directory, speechPath, fixtures);
  return { name, fixtures, speech };
}

function numberEqual(expected, actual) {
  return Number.isFinite(actual) &&
    Math.abs(expected - actual) <= 4 * Number.EPSILON * Math.max(Math.abs(expected), Math.abs(actual));
}

function matchesLabel(expected, actual) {
  return Object.entries(expected).every(([key, value]) => {
    if (key !== 'numbers') return actual[key] === value;
    return Array.isArray(actual.numbers) && actual.numbers.length === value.length &&
      value.every((number, i) => numberEqual(number, actual.numbers[i]));
  });
}

// Find the maximum one-to-one match. A kind-only label must not use up the
// only prediction that can satisfy another label with a verified slot.
function matchCount(labels, predictions) {
  const matchedLabels = new Map();
  function assign(labelIndex, visited) {
    for (const [i, prediction] of predictions.entries()) {
      if (visited.has(i) || !matchesLabel(labels[labelIndex], prediction)) continue;
      visited.add(i);
      const earlier = matchedLabels.get(i);
      if (earlier === undefined || assign(earlier, visited)) {
        matchedLabels.set(i, labelIndex);
        return true;
      }
    }
    return false;
  }
  for (const index of labels.keys()) assign(index, new Set());
  return matchedLabels.size;
}

function score(fixtures, extractPins, speech) {
  const scores = Object.fromEntries(sections.map((section) => [
    section,
    Object.fromEntries(kinds.map((kind) => [kind, { matched: 0, predicted: 0, labelled: 0 }])),
  ]));
  for (const fixture of fixtures) {
    const { id, lang, pins } = fixture;
    const text = speech ? speech.get(id) : fixture.text;
    // Midday in the fixture's local calendar. No UTC date rollover on the host.
    const now = new Date(2026, 10, 21, 12);
    const predicted = extractPins(text, lang, { now, ...context[lang] });
    if (predicted.some((pin) => !kinds.includes(pin.kind))) {
      throw new Error(`Unexpected pin kind from fixture ${id}.`);
    }
    for (const kind of kinds) {
      const labels = pins.filter((pin) => pin.kind === kind);
      const predictions = predicted.filter((pin) => pin.kind === kind);
      const matched = matchCount(labels, predictions);
      for (const section of [lang, 'all']) {
        scores[section][kind].matched += matched;
        scores[section][kind].predicted += predictions.length;
        scores[section][kind].labelled += labels.length;
      }
    }
  }
  return scores;
}

function evaluateDataset({ name, fixtures, speech }, extractPins) {
  return {
    name,
    title: name.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' '),
    count: fixtures.length,
    typed: fixtures.length ? score(fixtures, extractPins) : null,
    speech: speech ? score(fixtures, extractPins, speech) : null,
  };
}

function percent(numerator, denominator) {
  return denominator ? `${(numerator / denominator * 100).toFixed(1)}%` : '—';
}

function table(title, scores) {
  const lines = [
    title,
    '',
    '| Pin kind | English P / R | Japanese P / R | Combined P / R |',
    '|---|---:|---:|---:|',
  ];
  for (const kind of kinds) {
    const cells = sections.map((section) => {
      if (!scores) return '—';
      const { matched, predicted, labelled } = scores[section][kind];
      return `${percent(matched, predicted)} / ${percent(matched, labelled)}`;
    });
    lines.push(`| \`${kind}\` | ${cells.join(' | ')} |`);
  }
  return lines.join('\n');
}

function exampleCount(count) {
  return `${count} labelled ${count === 1 ? 'sentence' : 'sentences'}`;
}

function render(datasets) {
  return [
    'P / R are precision and recall. A dash means there is no measurement or the denominator was zero.',
    ...datasets.map(({ title, count, typed }) =>
      table(`**${title} typed text · ${typed ? exampleCount(count) : 'unmeasured'}**`, typed),
    ),
    ...datasets.map(({ title, count, speech }) => speech
      ? table(`**${title} on-device speech recognition · ${exampleCount(count)}**`, speech)
      : `**${title} on-device speech recognition** is unmeasured.`,
    ),
  ].join('\n\n');
}

function readmeWithTable(readme, markdown) {
  const begin = '<!-- evaluation:start -->';
  const end = '<!-- evaluation:end -->';
  const startIndex = readme.indexOf(begin);
  const finishIndex = readme.indexOf(end);
  if (startIndex < 0 || finishIndex < startIndex || readme.lastIndexOf(begin) !== startIndex ||
      readme.lastIndexOf(end) !== finishIndex) {
    throw new Error('docs/EVALUATION.md requires exactly one ordered pair of evaluation markers.');
  }
  return `${readme.slice(0, startIndex + begin.length)}\n\n${markdown}\n\n${readme.slice(finishIndex)}`;
}

async function writeBaseline(scores) {
  const precision = Object.fromEntries(sections.map((section) => [
    section,
    Object.fromEntries(kinds.map((kind) => {
      const { matched, predicted } = scores[section][kind];
      return [kind, { matched, predicted }];
    })),
  ]));
  await writeFile(baselinePath, `${JSON.stringify({ version: 1, precision }, null, 2)}\n`);
}

async function checkBaseline(path, scores) {
  const baseline = JSON.parse(await readFile(path, 'utf8'));
  if (baseline.version !== 1) throw new Error(`Unsupported precision baseline schema in ${path}.`);
  const drops = [];
  for (const section of sections) {
    for (const kind of kinds) {
      const previous = baseline.precision?.[section]?.[kind];
      if (!previous || !Number.isSafeInteger(previous.matched) ||
          !Number.isSafeInteger(previous.predicted) || previous.matched < 0 ||
          previous.matched > previous.predicted) {
        throw new Error(`Invalid precision baseline in ${path} for ${section} / ${kind}.`);
      }
      const current = scores[section][kind];
      if (previous.matched > 0 && (!current.predicted ||
          current.matched * previous.predicted < previous.matched * current.predicted)) {
        drops.push(`${section} / ${kind}: ${current.matched}/${current.predicted} (was ${previous.matched}/${previous.predicted})`);
      }
    }
  }
  if (drops.length) throw new Error(`Precision dropped relative to ${path}:\n${drops.join('\n')}`);
}

async function main() {
  const options = readOptions();
  const names = await corpusNames();
  if (options['independent-speech'] && !names.includes('independent')) {
    throw new Error('Independent speech results require en.jsonl and ja.jsonl in data/eval/independent.');
  }
  const speechPaths = new Map([
    ['authored', options.speech],
    ['independent', options['independent-speech']],
  ]);
  const datasets = await Promise.all(names.map((name) => readDataset(name, speechPaths.get(name))));

  const vite = await createServer({
    root,
    configFile: false,
    appType: 'custom',
    logLevel: 'error',
    server: { middlewareMode: true, watch: null, ws: false },
  });
  let reports;
  try {
    const { extractPins } = await vite.ssrLoadModule('/src/rules/index.ts');
    reports = datasets.map((dataset) => evaluateDataset(dataset, extractPins));
  } finally {
    await vite.close();
  }

  const authored = reports.find(({ name }) => name === 'authored');
  const markdown = render(reports);
  if (options['write-baseline']) await writeBaseline(authored.typed);
  if (options['check-readme']) {
    await checkBaseline(baselinePath, authored.typed);
    if (options.baseline) await checkBaseline(resolve(options.baseline), authored.typed);
  }
  if (options['write-readme'] || options['check-readme']) {
    const readme = await readFile(readmePath, 'utf8');
    const updated = readmeWithTable(readme, markdown);
    if (options['write-readme']) await writeFile(readmePath, updated);
    if (options['check-readme'] && updated !== readme) {
      throw new Error('docs/EVALUATION.md evaluation table is stale. Run npm run evaluate:update.');
    }
  }
  process.stdout.write(`${markdown}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
