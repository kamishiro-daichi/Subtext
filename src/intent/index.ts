import { acceptsResponse } from '../ai/prompts';
import { extractClockTimes, extractDate, extractNumbers, extractPins, normalizeNumbers, type Language, type Pin, type RuleContext } from '../rules';

export interface IntentSlots {
  who: string[];
  what: string;
  due: string[];
  clocks: string[];
  numbers: number[];
  names: string[];
  negation: string[];
  condition: string[];
}

export interface IntentCheck {
  passed: boolean;
  mismatches: (keyof IntentSlots)[];
}

const segmenters = typeof Intl.Segmenter === 'function'
  ? { en: new Intl.Segmenter('en', { granularity: 'word' }), ja: new Intl.Segmenter('ja', { granularity: 'word' }) }
  : null;
const terminalPeriod = /[.。]\s*$/u;
const sentenceBreak = /(?<=[!?。！？；;])|(?<!\bMr\.)(?<!\bMs\.)(?<!\bMrs\.)(?<!\bDr\.)(?<!\bProf\.)(?<=\.)\s+(?=[\p{Lu}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/u;

function basicText(text: string): string {
  return text.normalize('NFKC').replaceAll('’', "'").replace(/^\s*[-•*][ \t]+/gmu, '');
}

function normalizeWording(text: string, language: Language): string {
  if (language === 'ja') {
    return text.replace(/(?:して|し)(?:いただけます|もらえます)か[？?]?/gu, 'して')
      .replace(/してください/gu, 'して')
      .replace(/送付して/gu, '送って');
  }

  return text
    .replace(/\b(?:cannot|can't)\b/giu, 'can not')
    .replace(/\bwon't\b/giu, 'will not')
    .replace(/\b(should|must|would|could|do|does|did|is|are|was|were|have|has|had)n't\b/giu, '$1 not')
    // Courtesy markers may be dropped from a positive request to the listener.
    .replace(/^\s*please\s*,?\s+/iu, '')
    .replace(/^\s*(?:can|could|would) you (?:please\s+)?((?:send|share|check|review|confirm|prepare|submit|upload|forward|update|file)\b[^!?]+)\?\s*$/iu, '$1.')
    .replace(/\butilize\b/giu, 'use')
    .replace(/\bcommence\b/giu, 'start')
    .replace(/\bpurchase\b/giu, 'buy')
    .replace(/\bprior to\b/giu, 'before')
    .replace(/\bapproximately\b/giu, 'about');
}

function tokens(text: string, language: Language): string[] {
  const pieces = segmenters ? [...segmenters[language].segment(text)].map(({ segment }) => segment) : [text];
  return pieces.flatMap((piece) => piece.match(/\p{L}+(?:['’]\p{L}+)*|\p{N}+|[^\s]/gu) ?? [])
    .map((piece) => /^[A-Z]{2,}$/u.test(piece) ? piece : piece.toLocaleLowerCase(language));
}

function statements(text: string): string[] {
  return basicText(text).replace(/\r?\n/gu, ' ').split(sentenceBreak).map((part) => part.trim()).filter(Boolean);
}

function canonicalTokens(text: string, language: Language, now: Date): string[] {
  const clocks = extractClockTimes(text, language);
  const timing = extractDate(text, language, now);
  const date = timing && (timing.value || !clocks.some((clock) => timing.evidence.includes(clock.evidence))) ? timing : undefined;
  const dateIndex = date ? text.indexOf(date.evidence) : -1;
  const dateLength = date?.evidence.length ?? 0;
  const masked = date
    ? `${text.slice(0, dateIndex)}${' '.repeat(dateLength)}${text.slice(dateIndex + dateLength)}`
    : text;
  const spans = extractNumbers(masked, language).map(({ value, evidence, index }) => {
    const currency = (/円\s*$/u.test(evidence) ? '¥' : evidence.match(/\p{Sc}/u)?.[0]) ?? '';
    const unit = /(?:%|per ?cent|パーセント|割)\s*$/iu.test(evidence) ? 'ratio'
      : /(?:times|x|倍)\s*$/iu.test(evidence) ? 'factor' : '';
    return { index, length: evidence.trimEnd().length, token: `number:${currency}${value}:${unit}` };
  });
  spans.push(...clocks.map(({ index, evidence, value }) => ({ index, length: evidence.length, token: `clock:${value}` })));
  if (date) {
    const endOfDay = /^(?:eod\b|cob\b|終業時|営業時間内|end of (?:the |business )?day\b|close of business\b)/iu.test(date.evidence);
    const spokenTime = date.evidence.match(/\b(?:noon|lunch|morning|afternoon|midnight)\b|午前中|終業時|夕方/iu)?.[0];
    const value = date.value ?? date.evidence.toLocaleLowerCase(language);
    spans.push({ index: dateIndex, length: dateLength, token: `date:${value}:${spokenTime ?? (endOfDay ? 'end' : 'day')}` });
  }
  const result: string[] = [];
  let offset = 0;
  for (const span of spans.sort((a, b) => a.index - b.index)) {
    if (span.index < offset) continue;
    result.push(...tokens(text.slice(offset, span.index), language), span.token);
    offset = span.index + span.length;
  }
  result.push(...tokens(text.slice(offset), language));
  return result;
}

function canonicalWhat(raw: string, language: Language, now: Date): string {
  const parts = statements(raw).map((part) => normalizeWording(part, language));
  if (parts.length) parts[parts.length - 1] = parts[parts.length - 1].replace(terminalPeriod, '');
  return parts.flatMap((part) => canonicalTokens(part, language, now)).join(' ');
}

function normalizeNames(values: (string | undefined)[], language: Language): string[] {
  return [...new Set(values.flatMap((value) => value ? [basicText(value).trim().toLocaleLowerCase(language)] : []))].sort();
}

export function extractIntent(text: string, language: Language, context: RuleContext = {}): IntentSlots {
  const now = context.now ?? new Date();
  const parts = statements(text);
  const pins = parts.flatMap((sentence) => extractPins(sentence, language, { ...context, now }));
  const conditions = pins.filter((pin) => pin.kind === 'condition');
  return {
    who: normalizeNames(pins.filter((pin) => pin.kind !== 'name').map((pin) => pin.who), language),
    what: canonicalWhat(text, language, now),
    due: [...new Set(pins.flatMap((pin) => pin.due ? [pin.due] : []))].sort(),
    clocks: extractClockTimes(text, language).map(({ value }) => value),
    numbers: parts.flatMap((statement) => {
      const date = extractDate(statement, language, now);
      return normalizeNumbers(date ? statement.replace(date.evidence, ' ') : statement, language);
    }),
    names: normalizeNames(pins.filter((pin) => pin.kind === 'name').map((pin) => pin.who ?? pin.evidence), language),
    negation: [...new Set(pins.filter((pin) => pin.negated)
      .map((pin) => canonicalWhat(pin.what ?? pin.evidence, language, now)))],
    condition: conditions.filter((pin) => pin.condition).map((pin) => canonicalWhat(pin.condition ?? '', language, now)),
  };
}

export function checkIntent(before: string, after: string, language: Language, context: RuleContext = {}): IntentCheck {
  const fixedContext = { ...context, now: context.now ?? new Date() };
  const original = extractIntent(before, language, fixedContext);
  const adjusted = extractIntent(after, language, fixedContext);
  const mismatches = (Object.keys(original) as (keyof IntentSlots)[]).filter((slot) =>
    JSON.stringify(original[slot]) !== JSON.stringify(adjusted[slot]),
  );
  return { passed: original.what.length > 0 && !mismatches.length, mismatches };
}

type ModelPin = Pick<Pin, 'kind' | 'evidence' | 'who' | 'what' | 'due' | 'numbers' | 'negated' | 'condition'>;

export function verifyPins(raw: string, original: string, language: Language, context: RuleContext = {}): Pin[] | null {
  if (!acceptsResponse('pins', raw)) return null;
  const input = JSON.parse(raw) as { pins: ModelPin[] };
  const now = context.now ?? new Date();
  const rules = extractPins(original, language, { ...context, now });
  const verified: Pin[] = [];
  for (const model of input.pins) {
    if (!original.includes(model.evidence)) return null;
    const candidate = rules.find((pin) => pin.kind === model.kind &&
      (model.evidence.includes(pin.evidence) || pin.evidence.includes(model.evidence)));
    if (!candidate) return null;

    const sameWording = (proposed: string | undefined, supported: string | undefined) =>
      proposed === undefined || (supported !== undefined && canonicalWhat(proposed, language, now) === canonicalWhat(supported, language, now));
    const bareName = candidate.who?.replace(/^(?:mr|mrs|ms|dr)\.?\s+/iu, '').replace(/(?:さん|様|部長|課長)$/u, '');
    if ((!sameWording(model.who, candidate.who) && !sameWording(model.who, bareName)) || !sameWording(model.what, candidate.what) ||
        !sameWording(model.condition, candidate.condition)) return null;
    if (model.negated !== undefined && model.negated !== (candidate.negated ?? false)) return null;
    if (model.due !== undefined) {
      const proposedDate = extractDate(model.due, language, now);
      if (!proposedDate?.value || proposedDate.evidence !== model.due.trim() || proposedDate.value !== candidate.due) return null;
    }
    if (model.numbers !== undefined && JSON.stringify(model.numbers) !== JSON.stringify(candidate.numbers ?? [])) return null;
    if (!verified.includes(candidate)) verified.push(candidate);
  }
  return verified;
}

const pressureTerms: Record<Language, RegExp> = {
  en: /\b(?:urgent(?:ly)?|immediately|right (?:now|away)|asap|as soon as possible|or else|must|mandatory|last chance|final warning|no excuses)\b/giu,
  ja: /大至急|至急|今すぐ|直ちに|すぐに|必ず|絶対に|さもないと|最後のチャンス/gu,
};

/** THEORY.md I4: help never adds pressure. True when the restatement has more urgency or threat words than the original. */
export function addsPressure(before: string, after: string, language: Language): boolean {
  const count = (text: string) => text.normalize('NFKC').match(pressureTerms[language])?.length ?? 0;
  return count(after) > count(before);
}

export function verifyRewrite(raw: string, original: string, language: Language, context?: RuleContext): string[] | null {
  if (!acceptsResponse('rewrite', raw)) return null;
  const { lines } = JSON.parse(raw) as { lines: string[] };
  if (lines.some((line) => /[\r\n]/u.test(line))) return null;
  if (addsPressure(original, lines.join('\n'), language)) return null;
  return checkIntent(original, lines.join('\n'), language, context).passed ? lines : null;
}

export function verifyRewind(
  raw: string,
  originalLines: readonly string[],
  language: Language,
  context?: RuleContext,
): string[] | null {
  const lines = verifyRewrite(raw, originalLines.join('\n'), language, context);
  if (!lines || lines.length < originalLines.length || lines.some((line) => statements(line).length > 1)) return null;
  return lines;
}

export type RewriteAttempt<T> =
  | { status: 'pass'; lines: string[]; result: T; attempts: number }
  | { status: 'fail' | 'unavailable'; attempts: number };

export async function tryVerifiedRewrite<T extends { text: string }>(
  original: string,
  language: Language,
  generate: (attempt: number) => Promise<T | null>,
  context?: RuleContext,
): Promise<RewriteAttempt<T>> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    let result: T | null;
    try {
      result = await generate(attempt);
    } catch {
      result = null;
    }
    if (!result) return { status: attempt === 1 ? 'unavailable' : 'fail', attempts: attempt };
    const lines = verifyRewrite(result.text, original, language, context);
    if (lines) return { status: 'pass', lines, result, attempts: attempt };
  }
  return { status: 'fail', attempts: 2 };
}
