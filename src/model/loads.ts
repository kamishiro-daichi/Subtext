import { findTermSpans, type WordLevel } from '../dict';
import { extractClockTimes, extractDate, extractNumbers, type Language, type Pin } from '../rules';
import { englishConditions } from '../rules/en';
import { escapeRegExp, trimPhrase } from '../rules/matching';

export const DIMENSIONS = ['words', 'figures', 'logic', 'changes', 'pace'] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type SlotKind = 'word' | 'phrase' | 'number' | 'date' | 'time' | 'condition' | 'negation'
  | 'correction' | 'name' | 'length' | 'speed';

export interface Slot {
  id: string;
  kind: SlotKind;
  dimension: Dimension;
  load: number;
  /** Literal evidence where available. Slots are session data and never serialized into the listener model. */
  text: string;
  value?: number | string;
  previous?: string;
  /** Current reading when this earlier figure was superseded in the same line. */
  supersededBy?: string;
  correctedKind?: 'number' | 'date' | 'time' | 'name' | 'condition';
  termId?: string;
}

export interface LoadOptions {
  now?: Date;
  durationMs?: number;
  probabilityNew?: (termId: string, level?: WordLevel) => number;
  /** Exact indirect phrases declared by the fictional script, when supplied. */
  phrases?: readonly string[];
}

type Load = Omit<Slot, 'id'>;
interface Span {
  start: number;
  end: number;
}

function covers(span: Span, position: number): boolean {
  return position >= span.start && position < span.end;
}

function blank(text: string, { start, end }: Span): string {
  return text.slice(0, start) + ' '.repeat(end - start) + text.slice(end);
}

function wordSlots(text: string, language: Language, options: LoadOptions) {
  const phraseSpans: Span[] = [];
  const words: Load[] = findTermSpans(text, language).map(({ entry, start, end }) => {
    const phrase = entry.kind === 'phrase';
    if (phrase) phraseSpans.push({ start, end });
    const probability = options.probabilityNew?.(entry.id, entry.level) ?? 0;
    const load = phrase ? 1 : Number.isFinite(probability) ? Math.max(0, Math.min(1, probability)) : 0;
    return { kind: phrase ? 'phrase' : 'word', dimension: 'words', text: text.slice(start, end), termId: entry.id, load };
  });
  for (const phrase of options.phrases ?? []) {
    const value = escapeRegExp(phrase.trim()).replace(/['’]/gu, "['’]").replace(/\s+/gu, '\\s+');
    if (!value) continue;
    const pattern = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${value}(?![\\p{L}\\p{M}\\p{N}])`, 'giu');
    for (const match of text.matchAll(pattern)) {
      const start = match.index;
      if (phraseSpans.some((span) => covers(span, start))) continue;
      phraseSpans.push({ start, end: start + match[0].length });
      words.push({ kind: 'phrase', dimension: 'words', text: match[0], load: 1 });
    }
  }
  return { words, phraseSpans };
}

interface FigureSlot extends Load {
  index: number;
}

function dateSlots(text: string, language: Language, now: Date): { dates: FigureSlot[]; numeric: string } {
  let numeric = text;
  const dates: FigureSlot[] = [];
  for (;;) {
    const date = extractDate(numeric, language, now);
    if (!date) break;
    const start = numeric.indexOf(date.evidence);
    if (start < 0) break;
    numeric = blank(numeric, { start, end: start + date.evidence.length });
    if (!date.value) continue;
    const times = extractClockTimes(date.evidence, language);
    const withoutClocks = times.reduceRight((source, clock) =>
      blank(source, { start: clock.index, end: clock.index + clock.evidence.length }), date.evidence);
    const words = trimPhrase(withoutClocks.replace(/^\s+on\s+|\s+at\s+$/giu, ''));
    if (words) dates.push({ kind: 'date', dimension: 'figures', text: words, value: date.value, load: 1, index: start });
  }
  return { dates, numeric };
}

function currentAmounts(pin: Pin, language: Language): string | undefined {
  if (!pin.numbers?.length) return undefined;
  const matches = extractNumbers(pin.evidence, language);
  return pin.numbers.map((value) => matches.find((match) => match.value === value)?.evidence ?? String(value))
    .join(language === 'ja' ? '、' : ', ');
}

function heardPrevious(text: string, language: Language, pins: readonly Pin[], kind: 'due' | 'clock' | 'numbers') {
  return pins.flatMap((pin) => {
    if (pin.kind !== 'correction' || pin.previousSlot !== kind || !pin.previous) return [];
    const evidenceAt = text.indexOf(pin.evidence);
    const withinEvidence = pin.evidence.indexOf(pin.previous);
    const supersededBy = kind === 'clock' ? pin.clockText : kind === 'due' ? pin.dueText : currentAmounts(pin, language);
    return evidenceAt < 0 || withinEvidence < 0 ? [] : [{
      text: pin.previous, index: evidenceAt + withinEvidence, supersededBy,
    }];
  });
}

function figureSlots(text: string, language: Language, pins: readonly Pin[], now: Date): Load[] {
  const { dates, numeric } = dateSlots(text, language, now);
  const clocks: FigureSlot[] = extractClockTimes(text, language).map(({ evidence, index, value }) =>
    ({ kind: 'time', dimension: 'figures', text: evidence, index, value, load: 1 }));
  for (const before of heardPrevious(text, language, pins, 'clock')) {
    const clock = extractClockTimes(before.text, language, { bareHour: true })[0];
    if (!clock) continue;
    const appeared = clocks.find((slot) => slot.index === before.index && slot.value === clock.value);
    if (appeared) appeared.supersededBy = before.supersededBy;
    else clocks.push({ ...before, kind: 'time', dimension: 'figures', value: clock.value, load: 1 });
  }
  for (const before of heardPrevious(text, language, pins, 'due')) {
    const date = extractDate(before.text, language, now, true);
    if (!date?.value) continue;
    const appeared = dates.find((slot) => covers({ start: slot.index, end: slot.index + slot.text.length }, before.index) &&
      slot.value === date.value);
    if (appeared) appeared.supersededBy = before.supersededBy;
    else dates.push({ ...before, kind: 'date', dimension: 'figures', value: date.value, load: 1 });
  }

  const matches = extractNumbers(numeric, language);
  const oldAmounts = heardPrevious(text, language, pins, 'numbers');
  const used = new Set<(typeof matches)[number]>();
  const figures: FigureSlot[] = matches.flatMap((match) => {
    const before = oldAmounts.find((prior) => covers({ start: prior.index, end: prior.index + prior.text.length }, match.index));
    if (!before) return [];
    used.add(match);
    return [{ kind: 'number', dimension: 'figures', text: match.evidence, index: match.index, value: match.value, load: 1,
      supersededBy: before.supersededBy }];
  });
  for (const pin of pins) {
    for (const value of pin.numbers ?? []) {
      const current = matches.find((candidate) => candidate.value === value && !used.has(candidate));
      if (current) used.add(current);
      figures.push({ kind: 'number', dimension: 'figures', text: current?.evidence ?? String(value),
        index: current?.index ?? text.length, value, load: 1 });
    }
  }

  return [dates, clocks, figures].flatMap((values) => values.sort((left, right) => left.index - right.index)
    .map(({ index: _index, ...value }, index) => ({ ...value, load: index === 1 ? 1.5 : 1 })));
}

interface LogicSlot extends Span {
  text: string;
  kind: 'condition' | 'negation';
}

function logicSlots(text: string, language: Language, pins: readonly Pin[], phrases: readonly Span[]): Load[] {
  const roles = pins.filter((pin) => pin.kind === 'condition' || pin.kind === 'request' || pin.kind === 'question_to_me');
  if (!roles.length) return [];
  const scoped: LogicSlot[] = [];
  function add(phrase: string | undefined, kind: LogicSlot['kind']): void {
    if (!phrase) return;
    const start = text.indexOf(phrase);
    if (start < 0 || phrases.some((span) => covers(span, start)) ||
      scoped.some((slot) => slot.start === start && slot.kind === kind)) return;
    scoped.push({ text: phrase, kind, start, end: start + phrase.length });
  }
  for (const pin of roles) {
    if (pin.condition !== pin.negationText) add(pin.condition, 'condition');
    add(pin.negationText, 'negation');
  }
  if (language === 'en' && roles.some((pin) => pin.condition || pin.negationText)) {
    for (const match of englishConditions(text, roles.some((pin) => pin.kind === 'request'))) {
      if (match.clause !== match.negationText) add(match.clause, 'condition');
      add(match.negationText, 'negation');
    }
  }
  return scoped.sort((left, right) => left.start - right.start).map((part) => {
    const nested = scoped.some((parent) => parent.kind === 'condition' && part.start > parent.start && covers(parent, part.start)
      && !/\b(?:and|or)\s*$/iu.test(text.slice(parent.start, part.start)));
    return { kind: part.kind, dimension: 'logic', text: part.text, load: nested ? 1.5 : 1 };
  });
}

function changeSlots(pins: readonly Pin[], language: Language): Load[] {
  const atomic = pins.filter((pin) => pin.kind === 'correction');
  const corrections = atomic.length ? atomic : pins.filter((pin) => pin.previous);
  return corrections.map((pin) => {
    const load = pin.correctionAcrossSentences ? 1.5 : 1;
    const correctedKind = pin.previousSlot === 'due' || pin.due ? 'date'
      : pin.previousSlot === 'clock' || pin.clock ? 'time'
      : pin.previousSlot === 'numbers' || pin.numbers?.length ? 'number'
      : pin.previousSlot === 'who' || pin.who ? 'name'
      : pin.previousSlot === 'condition' || pin.condition ? 'condition' : undefined;
    const value = pin.due ?? pin.clock ?? pin.numbers?.[0] ?? pin.who ?? pin.condition ?? pin.what;
    const text = pin.dueText ?? pin.clockText ?? currentAmounts(pin, language) ?? pin.who ?? pin.condition ?? pin.what ?? pin.evidence;
    return { kind: 'correction', dimension: 'changes', load, text, value, previous: pin.previous, correctedKind };
  });
}

const segmenters = typeof Intl.Segmenter === 'function'
  ? { en: new Intl.Segmenter('en', { granularity: 'word' }), ja: new Intl.Segmenter('ja', { granularity: 'word' }) }
  : undefined;

function paceSlots(text: string, language: Language, pins: readonly Pin[], durationMs?: number): Load[] {
  const names = new Map<string, string>();
  for (const pin of pins) {
    if (pin.who && !names.has(pin.who.toLocaleLowerCase(language))) names.set(pin.who.toLocaleLowerCase(language), pin.who);
  }
  const slots: Load[] = [...names.values()].map((name, index) =>
    ({ kind: 'name', dimension: 'pace', load: index === 0 ? 0 : 0.5, text: name, value: name }));
  const pieces = segmenters ? [...segmenters[language].segment(text)] : undefined;
  const count = pieces ? pieces.filter(({ isWordLike }) => isWordLike).length : text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  const length = Math.max(0, count - 15) / 15;
  if (length > 0) slots.push({ kind: 'length', dimension: 'pace', load: length, text, value: count });
  if (durationMs !== undefined && Number.isFinite(durationMs) && durationMs > 0) {
    const rate = count / (durationMs / 1_000);
    const speed = Math.max(0, rate - 2.5);
    if (speed > 0) slots.push({ kind: 'speed', dimension: 'pace', load: speed, text, value: rate });
  }
  return slots;
}

/** Extracts deterministic evidence and loads from one heard line for the listener model. */
export function lineLoads(text: string, language: Language, pins: readonly Pin[], options: LoadOptions = {}): Slot[] {
  const { words, phraseSpans } = wordSlots(text, language, options);
  const slots = [
    ...words,
    ...figureSlots(text, language, pins, options.now ?? new Date()),
    ...logicSlots(text, language, pins, phraseSpans),
    ...changeSlots(pins, language),
    ...paceSlots(text, language, pins, options.durationMs),
  ];
  const counts = new Map<SlotKind, number>();
  return slots.map((slot) => {
    const index = counts.get(slot.kind) ?? 0;
    counts.set(slot.kind, index + 1);
    return { ...slot, id: `${slot.kind}:${index}` };
  });
}
