// Design token guard (docs/REVIEW_DS.md step 8).
//
// Counts values in the app's stylesheets that bypass the design tokens:
//   colour   a hex, rgb()/hsl() or named colour outside :root
//   type     a font-size outside :root that is not var(--t-*) or inherit
//   spacing  a gap, padding or margin length that is not 0, auto, var(--space-*), var(--gutter)
//            or a token-only calc()/min()/max() (env() and percentages allowed)
//   radius   a border-radius that is not a radius token, 0 or 50%
//
// The counts are a ratchet: they may fall but never rise above tools/token-baseline.json.
//   node tools/check-tokens.mjs           check against the baseline (CI)
//   node tools/check-tokens.mjs --write   record the current counts as the new baseline
//   node tools/check-tokens.mjs --list    print every finding with its line
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const BASELINE = join(ROOT, 'tools/token-baseline.json');
const CATEGORIES = ['colour', 'type', 'spacing', 'radius'];

const NAMED = new Set(`aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown
burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray
darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue
darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite
forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory
khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen
lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime
limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue
mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive
olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum
powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue
slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke
yellow yellowgreen`.split(/\s+/u));

const SPACING = /^(?:gap|row-gap|column-gap|padding|margin)(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?$/u;
const LENGTH = /(?<![\w-])-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|ch|ex|vw|vh|dvh|svh|lvh|vmin|vmax|cqi|cqb)(?![\w-])/iu;

/** Splits CSS into declarations, remembering whether each sits inside a :root rule. */
function declarations(css) {
  const source = css.replace(/\/\*[\s\S]*?\*\//gu, (comment) => comment.replace(/[^\n]/gu, ' '));
  const result = [];
  const stack = [];
  let start = 0;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (char === '{') {
      stack.push(source.slice(start, index).trim());
      start = index + 1;
    } else if (char === '}' || char === ';') {
      const text = source.slice(start, index);
      const colon = text.indexOf(':');
      if (stack.length && colon > 0 && !/^\s*@/u.test(text)) {
        const property = text.slice(0, colon).trim().toLowerCase();
        const value = text.slice(colon + 1).trim();
        const line = source.slice(0, start + text.search(/\S/u)).split('\n').length;
        const inRoot = stack.some((selector) => /^:root\b/u.test(selector));
        if (/^[\w-]+$/u.test(property)) result.push({ property, value, line, inRoot });
      }
      if (char === '}') stack.pop();
      start = index + 1;
    }
  }
  return result;
}

function withoutUrls(value) {
  return value.replace(/url\((?:[^()"']|"[^"]*"|'[^']*')*\)/giu, 'url()');
}

function colourFinding({ property, value, inRoot }) {
  if (inRoot) return;
  const plain = withoutUrls(value);
  if (/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/iu.test(plain)) return 'colour';
  if (property.startsWith('--') || property === 'font-family' || property === 'content') return;
  for (const word of plain.toLowerCase().match(/(?<![\w-])[a-z]+(?![\w-])/gu) ?? []) if (NAMED.has(word)) return 'colour';
}

function typeFinding({ property, value, inRoot }) {
  // :root may scale the whole page (the large-text setting); every text style below it uses a token.
  if (inRoot) return;
  if (property === 'font-size') return /^(?:var\(--t-[\w-]+\)|inherit)$/u.test(value) ? undefined : 'type';
  if (property === 'font' && !/var\(--t-[\w-]+\)/u.test(value) && LENGTH.test(value)) return 'type';
}

function spacingFinding({ property, value }) {
  if (!SPACING.test(property)) return;
  return LENGTH.test(value.replace(/env\([^)]*\)/giu, '')) ? 'spacing' : undefined;
}

function radiusFinding({ property, value }) {
  if (!/^border(?:-[a-z]+)*-radius$/u.test(property)) return;
  return value.split(/\s+|\//u).filter(Boolean).every((part) => /^(?:0|50%|var\(--radius-[\w-]+\))$/u.test(part))
    ? undefined : 'radius';
}

export function findings(css) {
  const result = [];
  for (const declaration of declarations(css)) {
    for (const check of [colourFinding, typeFinding, spacingFinding, radiusFinding]) {
      const category = check(declaration);
      if (category) result.push({ category, ...declaration });
    }
  }
  return result;
}

function stylesheets(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return stylesheets(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

function count() {
  const counts = {};
  const all = [];
  for (const path of stylesheets(join(ROOT, 'src')).sort()) {
    const file = relative(ROOT, path);
    const found = findings(readFileSync(path, 'utf8'));
    counts[file] = Object.fromEntries(CATEGORIES.map((category) => [category, found.filter((f) => f.category === category).length]));
    all.push(...found.map((f) => ({ file, ...f })));
  }
  return { counts, all };
}

function main() {
  const args = new Set(process.argv.slice(2));
  const { counts, all } = count();
  if (args.has('--list')) for (const f of all) console.log(`${f.file}:${f.line} ${f.category} ${f.property}: ${f.value}`);
  const total = (category) => Object.values(counts).reduce((sum, row) => sum + row[category], 0);
  console.log(`Token findings: ${CATEGORIES.map((c) => `${c} ${total(c)}`).join(', ')}`);
  if (args.has('--write')) {
    writeFileSync(BASELINE, JSON.stringify(counts, null, 2) + '\n');
    console.log(`Wrote ${relative(ROOT, BASELINE)}.`);
    return;
  }
  const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
  const rises = [];
  for (const [file, row] of Object.entries(counts)) {
    for (const category of CATEGORIES) {
      const allowed = baseline[file]?.[category] ?? 0;
      if (row[category] > allowed) rises.push(`${file}: ${category} ${row[category]} (baseline ${allowed})`);
    }
  }
  if (rises.length) {
    console.error('New values bypass the design tokens (docs/design/system/project/tokens.json):');
    for (const rise of rises) console.error('  ' + rise);
    console.error('Use the tokens, or run with --list to see each finding.');
    process.exit(1);
  }
  console.log('Token check passed.');
}

if (import.meta.url === `file://${process.argv[1]}`) main();
