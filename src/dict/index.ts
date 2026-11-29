import english from '../../data/dict/en.json';
import japanese from '../../data/dict/ja.json';
import type { Language } from '../rules';

export interface TermHint {
  hint1: string;
  hint2: string;
  meaning: string;
}

export type WordLevel = 1 | 2 | 3;

export interface TermEntry extends TermHint {
  id: string;
  term: string;
  kind?: 'phrase';
  level: WordLevel;
  gloss: string;
  ja?: string;
  offer?: string;
  offerJa?: string;
  /** A vague or context-dependent expression: usual meaning, no invented number, and a line to ask (THEORY I8). */
  vague?: boolean;
}

const entries: Record<Language, readonly TermEntry[]> = { en: english as TermEntry[], ja: japanese as TermEntry[] };
const entriesById = new Map<string, { entry: TermEntry; language: Language }>();
for (const language of ['en', 'ja'] as const) {
  for (const entry of entries[language]) entriesById.set(entry.id, { entry, language });
}
const aliases: Record<Language, Readonly<Record<string, string>>> = {
  en: {
    'burndown chart': 'burn down chart', signoff: 'sign off', deliverables: 'deliverable',
    aligned: 'align', aligning: 'align', aligns: 'align',
  },
  ja: { 'apiクォータ': 'apiの上限', 'レイテンシー': 'レイテンシ' },
};

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase().replaceAll('’', "'").replace(/[-‐‑–]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function dictionary(language: Language): readonly TermEntry[] {
  return entries[language];
}

export function lookupTermById(id: string): { entry: TermEntry; language: Language } | undefined {
  return entriesById.get(id);
}

export function lookupTerm(term: string, language: Language): TermEntry | undefined {
  const name = normalize(term);
  const canonical = Object.hasOwn(aliases[language], name) ? aliases[language][name] : name;
  return entries[language].find((entry) => normalize(entry.term) === canonical);
}

export interface TermMatch {
  entry: TermEntry;
  start: number;
  end: number;
}

const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

function* codePoints(text: string) {
  let index = 0;
  for (const segment of text) {
    yield { segment, index };
    index += segment.length;
  }
}

// A normalized search character remembers the full range of the original
// grapheme or run of whitespace. The preview can use untouched source slices.
function searchableText(text: string): { source: string; offsets: { start: number; end: number }[] } {
  let source = '';
  const offsets: { start: number; end: number }[] = [];
  for (const { segment, index } of graphemes?.segment(text) ?? codePoints(text)) {
    const normalized = segment.normalize('NFKC').toLowerCase().replaceAll('’', "'").replace(/[-‐‑–\s]/gu, ' ');
    const end = index + segment.length;
    for (let i = 0; i < normalized.length; i++) {
      const char = normalized[i];
      if (char === ' ' && source.endsWith(' ')) {
        const previous = offsets[offsets.length - 1];
        previous.end = end;
      } else {
        source += char;
        offsets.push({ start: index, end });
      }
    }
  }
  return { source, offsets };
}

/** A familiar spelling can have an unrelated sense in running speech. */
function expressionFits(term: string, source: string, start: number, end: number): boolean {
  if (source.trim() === term) return true;
  const before = source.slice(0, start);
  const after = source.slice(end);
  switch (term) {
    case 'wicked':
      return /^\s+(?:good|great|cool|awesome|fun|fast|slow|cold|hot|warm|hard|easy|nice|smart|tasty|expensive|cheap|busy|late|early|tired|long|short|loud|quiet|big|small|funny|bad)\b/u.test(after);
    case 'pop':
      return /\b(?:a can of|a bottle of|a glass of|drink|drinks|some|have a|order a|diet|cold|fizzy)\s+$/u.test(before)
        || /^\s+(?:or soda|instead of water|to drink)\b/u.test(after);
    case 'to go':
      return /\b(?:order|food|drink|coffee|tea|pizza|sandwich|lunch|dinner|meal|this|that|mine|one|it|for here or)\s+$/u.test(before);
    default:
      return true;
  }
}

export function findTermSpans(text: string, language: Language): TermMatch[] {
  const { source, offsets } = searchableText(text);
  const matches: TermMatch[] = [];
  for (const entry of entries[language]) {
    const name = normalize(entry.term);
    const spellings = [
      name,
      ...Object.entries(aliases[language]).filter(([, canonical]) => canonical === name).map(([alias]) => alias),
    ];
    for (const spelling of spellings) {
      let start = source.indexOf(spelling);
      while (start !== -1) {
        const end = start + spelling.length;
        const before = source.slice(Math.max(0, start - 2), start);
        const after = source.slice(end, end + 2);
        const standalone = !/[\p{L}\p{M}\p{N}]$/u.test(before) &&
          (spelling.endsWith('/') || !/^[\p{L}\p{M}\p{N}]/u.test(after));
        if (language === 'ja' || (standalone && expressionFits(name, source, start, end))) {
          matches.push({ entry, start: offsets[start].start, end: offsets[end - 1].end });
        }
        start = source.indexOf(spelling, end);
      }
    }
  }
  matches.sort((a, b) => a.start - b.start || b.end - a.end);
  let coveredUntil = 0;
  return matches.filter(({ start, end }) => {
    if (start < coveredUntil) return false;
    coveredUntil = end;
    return true;
  });
}

export function findTerms(text: string, language: Language): TermEntry[] {
  return [...new Set(findTermSpans(text, language).map(({ entry }) => entry))];
}

export function parseTermHint(raw: string): TermHint | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Object.keys(value).length !== 3) return null;
    const { hint1, hint2, meaning } = value as Record<string, unknown>;
    const isLine = (line: unknown): line is string =>
      typeof line === 'string' && line.trim().length > 0 && line.length <= 350 && !/[\r\n]/u.test(line);
    return isLine(hint1) && isLine(hint2) && isLine(meaning) ? { hint1, hint2, meaning } : null;
  } catch {
    return null;
  }
}
