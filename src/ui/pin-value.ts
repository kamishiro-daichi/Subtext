import { practiceRecapMessages } from '../i18n/practice-recap';
import { keepUnitsTogether } from './units';
import { findTerms } from '../dict';
import { helpMessages } from '../i18n/help';
import { plainRestatement } from '../model/restatement';
import type { TranslationControl } from './translation';
import type { Copy, Language } from '../i18n';
import type { MeetingPin } from '../meeting';
import { extractClockTimes, extractDate, extractNumbers, type PinKind } from '../rules';
import { englishMeasurementUnits } from '../rules/en/quantities';
import { escapeRegExp } from '../rules/matching';
import { button, element } from './dom';
import { renderWhichPart, type PartInteraction } from './which-part';

interface Span {
  start: number;
  end: number;
}

type RowPin = MeetingPin;

/** A display-only line. It never enters the pin extractor, its evaluation or stored records. */
export interface WordsRow {
  kind: 'words';
  id: string;
  text: string;
  at: number;
  speaker?: MeetingPin['speaker'];
}

export type DisplayRow = MeetingPin | WordsRow;

export interface PinView {
  who?: string;
  what: string;
  when?: string;
  whenDate?: string;
  catch?: Span;
  figures: Span[];
  previous?: string;
  changedAt?: number;
  originals: string[];
  inlineWhen?: Span;
  previousOn?: 'what' | 'when';
  toYou: boolean;
}

const percentUnit = /(?:%|percent|per cent|パーセント|割(?:\s*[\p{L}\p{N}]+分)?(?:\s*[\p{L}\p{N}]+厘)?)$/iu;
const includedMeasurement = new RegExp(`(?:\\s+|(?<=\\d))(?:${englishMeasurementUnits})$`, 'iu');
const englishNegation = /\b(?:(?:do|does|did|must|can|could|would|should|will|is|are|have|has)\s+not|(?:do|does|did|must|ca|could|would|should|wo|is|are|have|has)n['’]t|never|cannot|no longer|not)\b/iu;
const japaneseNegation = /[\p{Script=Han}\p{Script=Katakana}]{1,6}(?:しない|できない|せず)|(?:[\p{Script=Han}][ぁ-ゟ]{1,3})?ない/u;
const figureUnits = {
  en: /^\s+(?:dollars?|euros?|pounds?|yen|copies|pages?|people|items?|units?|hours?|minutes?|seconds?|days?|weeks?|months?|years?|files?|seats?|tickets?|samples?|percentages?|kilograms?|grams?|met(?:ers?|res?)|kilomet(?:ers?|res?)|[kmg]b)\b/iu,
  ja: /^\s*(?:時間|秒間|分間|日間|週間|か月|ヶ月|カ月|ドル|ユーロ|ポンド|パーセント|件|個|本|枚|台|人|名|部|冊|回|秒|円|円分|[KMG]B)/u,
};
const plainJapaneseVerbs = [
  [/((?:追加|確認|共有|提出|作成|整理|選択|利用|連絡|変更|準備|予約|記入|修正|送付|更新|保管|削除|説明))して$/u, '$1する'],
  [/送って$/u, '送る'],
  [/使って$/u, '使う'],
  [/取って$/u, '取る'],
  [/見て$/u, '見る'],
  [/書いて$/u, '書く'],
] as const;

function findSpan(text: string, value: string | undefined, lang: Language): Span | undefined {
  if (!value) return undefined;
  const pattern = lang === 'en'
    ? new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(value)}(?![\\p{L}\\p{N}])`, 'iu') : undefined;
  const start = pattern ? pattern.exec(text)?.index ?? -1 : text.indexOf(value);
  return start === -1 ? undefined : { start, end: start + value.length };
}

function trimClause(text: string): string {
  const trimmed = text.trim().replace(/^[、,，;；]\s*|[\s、,，;；。]+$/gu, '');
  return /\b(?:[a-z]\.){2}$/iu.test(trimmed) ? trimmed : trimmed.replace(/\.+$/u, '');
}

function englishRequestIsComplete(text: string): boolean {
  return !/^(?:would|could|can|will)\s+you\b|^mind\s+\p{L}+ing\b/iu.test(text) &&
    !/\b(?:to|by|before|until|with|if|unless)\s*$/iu.test(text);
}

function requestClause(text: string, lang: Language): string | undefined {
  if (lang === 'en') return englishRequestIsComplete(text) ? text : undefined;
  for (const [teForm, plain] of plainJapaneseVerbs) {
    if (teForm.test(text)) return text.replace(teForm, plain);
  }
  // A polite request may have been truncated before its ending. Its full spoken form is safer.
  return /(?:て|で|お願い|ませんか)$/u.test(text) ? undefined : text;
}

function amountIsRetained(text: string, source: string, pin: RowPin, lang: Language): boolean {
  if (!pin.numbers?.length) return true;
  const available = extractNumbers(text, lang).map(({ value }) => value);
  const spoken = extractNumbers(source, lang).map(({ value }) => value);
  return pin.numbers.every((value) => !spoken.includes(value) || available.includes(value));
}

function hasCatch(text: string, pin: RowPin, lang: Language): boolean {
  const cue = pin.condition ?? pin.negationText;
  return !cue || Boolean(findSpan(text, cue, lang));
}

function withoutRecipient(text: string, name: string | undefined, lang: Language): { who?: string; text: string } {
  if (!name) return { text };
  const mention = findSpan(text, name, lang);
  if (!mention) return { who: name, text };
  const after = text.slice(mention.end);
  if (mention.start === 0 && /^\s*[,、，:：]\s*/u.test(after)) {
    return { who: name, text: after.replace(/^\s*[,、，:：]\s*/u, '') };
  }
  return { text };
}

const inlineRepair = {
  en: /^[\s,;:.!?–—-]+(?:sorry|actually|scratch\s+that|i\s+(?:meant|mean)|let\s+me\s+rephrase|correction)\b[\s,;:.!?–—-]+/iu,
  ja: /^[\s、，,;；]*?(?:(?:あっ?\s*[、,]?\s*)?違います|失礼(?:しました)?|正しくは|(?:あ[、,]?)?やっぱり|訂正(?:します|です)?|間違えました)[\s、，,;；：:]*/u,
};

function currentWithUnit(text: string, unit: string, lang: Language): string {
  if (!unit) return text;
  const first = extractNumbers(text, lang)[0];
  if (!first || first.index !== 0 || percentUnit.test(first.evidence.normalize('NFKC')) ||
    /[$£€¥円倍]|\s(?:times|[xX])$/u.test(first.evidence) || (lang === 'en' && includedMeasurement.test(first.evidence))) return text;
  const end = first.evidence.length;
  return /^[\s.!?。！？]*$/u.test(text.slice(end)) ? text.slice(0, end) + unit + text.slice(end) : text;
}

function withoutOldValue(text: string, previous: string | undefined, lang: Language, slot?: RowPin['previousSlot']): string {
  const old = findSpan(text, previous, lang);
  if (!old) return text;
  const start = text.slice(0, old.start);
  const end = text.slice(old.end);
  const spokenUnit = slot === 'numbers' ? figureUnits[lang].exec(end)?.[0] ?? '' : '';
  const priorUnit = spokenUnit || (slot === 'numbers' && lang === 'en' ? includedMeasurement.exec(text.slice(old.start, old.end))?.[0] ?? '' : '');
  const afterUnit = end.slice(spokenUnit.length);
  const cue = inlineRepair[lang].exec(afterUnit);
  if (cue) {
    const current = withoutCorrectionLead(afterUnit.slice(cue[0].length), lang, true);
    if (current) return start + currentWithUnit(current, priorUnit, lang);
  }
  if (lang === 'en') {
    const oldOnly = /^\s*(?:(?:it|that)(?:['’]s|\s+is|s)\s+)?not\s*$/iu;
    if (oldOnly.test(start) && /^\s*[,;]?\s*(?:it|that)(?:['’]s|\s+is|s)\s+\S/iu.test(end)) {
      return end.replace(/^[\s,;]+/u, '');
    }
    if (/^[\s.!?]*$/u.test(end) && /\b(?:not|instead of|rather than)\s+$/iu.test(start)) {
      return start.replace(/[,;]?\s*(?:\bnot|\binstead of|\brather than)\s+$/iu, '');
    }
    if (/^\s*not\s+$/iu.test(start) && /^\s*[,;]\s*/u.test(end)) {
      return end.replace(/^\s*[,;]\s*/u, '');
    }
  } else if (/^\s*(?:ではなく(?:て)?|じゃなくて|でなく(?:て)?)\s*[,、]?\s*/u.test(end)) {
    return start + end.replace(/^\s*(?:ではなく(?:て)?|じゃなくて|でなく(?:て)?)\s*[,、]?\s*/u, '');
  }
  return text;
}

function withoutCorrectionLead(text: string, lang: Language, standalone: boolean): string {
  const lead = lang === 'en'
    ? /^(?:(?:um|uh|oh)[,\s]+)*(?:(?:wait(?:[,\s]+no\b|(?=[,;:]))|actually|sorry|no(?=[,;:])|i\s+(?:meant|mean|said)|let\s+me\s+rephrase|scratch\s+that|correction)\b[\s,:;.!–—-]*)+/iu
    : /^(?:(?:えーと|あの|あっ?|えっ?)[、,\s]+)*(?:(?:やっぱり|やはり|違います|正しくは|失礼(?:しました)?|訂正(?:します|ですが|です)?|間違えました|いや)[、,\s：:。！!?]*)+/u;
  const clause = text.replace(lead, '');
  return standalone && lang === 'en' ? clause.replace(/^make\s+(?:it|that)\b[\s,:;.!–—-]+/iu, '') : clause;
}

function finishClause(text: string, lang: Language, question: boolean): string {
  const cased = lang === 'en' ? text.replace(/^([^\p{L}\p{N}]*)([a-z])/u,
    (_match, prefix: string, letter: string) => prefix + letter.toUpperCase()) : text;
  if (!question || !cased) return cased;
  return cased.replace(/(?:\s*[?？!！])+\s*$/u, '').trimEnd() + (lang === 'ja' ? '？' : '?');
}

function spokenDeadline(text: string, date: string, lang: Language): Span | undefined {
  const exact = findSpan(text, date, lang);
  if (!exact || lang === 'en') return exact;
  const tail = /^(?:の?(?:午前|午後)?[0-9０-９〇零一二三四五六七八九十:：]+時(?:[0-9０-９〇零一二三四五六七八九十]+分)?)?(?:まで(?:に)?|中に?)/u.exec(text.slice(exact.end));
  return { ...exact, end: exact.end + (tail?.[0].length ?? 0) };
}

function dateOutsideClause(text: string, date: Span, lang: Language, correctedDate: boolean): string {
  let before = text.slice(0, date.start);
  let after = text.slice(date.end);
  if (lang === 'en') {
    const dateLink = correctedDate && /\b(?:is|was|be)\s+(?:on|at)\s+(?:the\s+)?$/iu.test(before);
    if (!dateLink) before = before.replace(/\b(?:no later than|by|before|on|at|until)\s+(?:the\s+)?$/iu, '');
    if (/^\s*[.!?]*$/u.test(after)) after = '';
  } else {
    after = after.replace(/^\s*です(?=[。.!?\s]*$)/u, '');
  }
  return trimClause(before + after).replace(/[ \t]{2,}/gu, ' ');
}

function findCatch(text: string, pin: RowPin, lang: Language): Span | undefined {
  const condition = findSpan(text, pin.condition, lang);
  const exact = findSpan(text, pin.negationText, lang);
  const narrowCondition = condition && (condition.start > 0 || condition.end < trimClause(text).length);
  const sameScope = exact && condition?.start === exact.start && condition.end === exact.end;
  if (condition && (!pin.negated || (narrowCondition && !sameScope))) return condition;
  if (!exact && !pin.negated) return undefined;
  const scoped = exact ? text.slice(exact.start, exact.end) : text;
  const cue = lang === 'en' ? englishNegation.exec(scoped) : exact ? null : japaneseNegation.exec(scoped);
  if (!cue) return exact;
  const start = (exact?.start ?? 0) + cue.index;
  return { start, end: start + cue[0].length };
}

function numberLabel(amount: ReturnType<typeof extractNumbers>[number], lang: Language): string {
  const written = amount.evidence.normalize('NFKC');
  if (percentUnit.test(written)) {
    return new Intl.NumberFormat(lang, { style: 'percent', maximumSignificantDigits: 17 }).format(amount.value);
  }
  const numeric = new Intl.NumberFormat(lang, { maximumSignificantDigits: 17 }).format(amount.value);
  const prefix = written.match(/[$£€¥]/u)?.[0] ?? '';
  const suffix = written.match(/(?:\s+(?:times|x)|(?<=\d)x|倍|円)$/iu)?.[0]
    ?? (lang === 'en' ? includedMeasurement.exec(amount.evidence)?.[0] : undefined) ?? '';
  return numeric.startsWith('-') && prefix ? `-${prefix}${numeric.slice(1)}${suffix}` : prefix + numeric + suffix;
}

function overlaps(left: Span, right: Span | undefined): boolean {
  return Boolean(right && left.start < right.end && right.start < left.end);
}

function formatFigures(text: string, lang: Language, values: readonly number[], date?: Span) {
  let what = '';
  let through = 0;
  const figures: Span[] = [];
  const changes: { end: number; delta: number }[] = [];
  for (const amount of extractNumbers(text, lang)) {
    const end = amount.index + amount.evidence.length;
    if (amount.index < through || !values.includes(amount.value) || overlaps({ start: amount.index, end }, date)) continue;
    const label = numberLabel(amount, lang);
    const suffix = percentUnit.test(amount.evidence.normalize('NFKC')) ? '' : figureUnits[lang].exec(text.slice(end))?.[0] ?? '';
    what += text.slice(through, amount.index);
    const start = what.length;
    what += label + suffix;
    figures.push({ start, end: what.length });
    through = end + suffix.length;
    changes.push({ end, delta: label.length - amount.evidence.length });
  }
  function adjusted(span: Span | undefined): Span | undefined {
    if (!span) return undefined;
    const offset = (position: number) => position + changes.filter((change) => change.end <= position)
      .reduce((sum, change) => sum + change.delta, 0);
    return { start: offset(span.start), end: offset(span.end) };
  }
  return { what: what + text.slice(through), figures, adjusted };
}

function correctionPart(pin: RowPin, lang: Language): PinView['previousOn'] {
  if (!pin.previous) return undefined;
  if (pin.previousSlot) return pin.previousSlot === 'due' || pin.previousSlot === 'clock' ? 'when' : 'what';
  const oldDate = extractDate(pin.previous, lang, new Date(pin.at));
  return pin.dueText && oldDate?.evidence === pin.previous ? 'when' : 'what';
}

function shortRequestTiming(text: string, lang: Language, at: number): string | undefined {
  const value = trimClause(text);
  const date = extractDate(value, lang, new Date(at));
  if (date) {
    const prefix = lang === 'en' ? /^(?:by|before|on|at|until)\s+/iu : /^$/u;
    if (value.replace(prefix, '').toLocaleLowerCase(lang) === date.evidence.toLocaleLowerCase(lang)) return date.evidence;
  }
  const bare = lang === 'en' ? value.replace(/^(?:by|before|on|at|until)\s+/iu, '') : value;
  const clock = extractClockTimes(bare, lang, { bareHour: true })[0];
  return clock?.evidence === bare ? clock.evidence : undefined;
}

export function amountIn(line: string, lang: Language): string | undefined {
  for (const { index, value, evidence } of extractNumbers(line, lang)) {
    const following = line.slice(index + evidence.length);
    const unit = following.match(/^\s*(dollars?\b|euros?\b|pounds?\b|yen\b|ドル|円|ユーロ|ポンド)/iu)?.[1];
    if (/\p{Sc}|円/u.test(evidence)) return evidence;
    if (unit) return lang === 'ja' ? value + unit : value + ' ' + unit;
  }
}

export function presentPin(pin: RowPin, lang: Language, exactOriginal?: string): PinView {
  const previousOn = correctionPart(pin, lang);
  const corrected = pin.kind === 'correction' || Boolean(pin.previous);
  const evidence = pin.displayText ?? pin.evidence;
  const original = pin.displayText && pin.revisedAt === pin.at
    ? withoutOldValue(pin.evidence, pin.previous, lang, pin.previousSlot) : pin.evidence;
  const display = original !== pin.evidence ? original : evidence;
  const source = withoutOldValue(corrected ? withoutCorrectionLead(display, lang, pin.kind === 'correction') : display,
    pin.previous, lang, pin.previousSlot);
  const action = pin.what && (pin.kind === 'request' || pin.kind === 'question_to_me')
    ? requestClause(pin.what, lang) : pin.kind === 'deadline' || (pin.kind === 'correction' && pin.previousSlot === 'clock') ? pin.what : undefined;
  const shortTiming = action && pin.kind === 'request' ? shortRequestTiming(action, lang, pin.at) : undefined;
  const usableAction = action && !shortTiming && hasCatch(action, pin, lang) && amountIsRetained(action, source, pin, lang);
  let content = usableAction ? action : shortTiming && exactOriginal && !corrected ? exactOriginal : source;
  if (corrected) content = withoutCorrectionLead(content, lang, pin.kind === 'correction');
  if (pin.kind === 'name' && content.includes('·')) {
    content = content.split(/\s*·\s*/u).join(lang === 'ja' ? '、' : ', ');
  }
  const { who, text } = pin.kind === 'name'
    ? { who: trimClause(content) || pin.who, text: pin.what ?? '' }
    : withoutRecipient(content, pin.who, lang);
  const deadline = pin.dueText ?? pin.due ?? pin.clockText ?? shortTiming;
  const sourceDate = deadline ? spokenDeadline(source, deadline, lang) : undefined;
  const when = sourceDate ? source.slice(sourceDate.start, sourceDate.end) : deadline;
  // An extracted action may already have lost the final dot. Restore only dots in the source.
  let what = text;
  const abbreviation = /\b((?:[a-z]\.)+[a-z])$/iu.exec(what);
  if (abbreviation && source.toLowerCase().includes(abbreviation[1].toLowerCase() + '.')) what += '.';
  let inlineWhen: Span | undefined;
  if (deadline) {
    const date = spokenDeadline(what, deadline, lang);
    if (date) {
      const catchInText = findCatch(what, pin, lang);
      const remaining = dateOutsideClause(what, date, lang, previousOn === 'when');
      const containsOldValue = previousOn === 'when' && pin.previous && what.includes(pin.previous);
      if (!shortTiming && remaining && !overlaps(date, catchInText) && !containsOldValue) what = remaining;
      else inlineWhen = date;
    }
  }
  // Keep the range offsets aligned with the final display text.
  if (!inlineWhen) {
    what = trimClause(what);
    if (pin.kind === 'deadline' && lang === 'ja' && when) what = what.replace(/は$/u, '');
  }
  what = finishClause(what, lang, pin.kind === 'question_to_me');
  const catchInText = findCatch(what, pin, lang);
  const figures = formatFigures(what, lang, pin.numbers ?? [], inlineWhen);
  let previous = pin.previous;
  if (previous && (pin.previousSlot === 'numbers' || (!pin.previousSlot && pin.kind === 'number'))) {
    previous = formatFigures(previous, lang, extractNumbers(previous, lang).map(({ value }) => value)).what;
  }
  const originals = [...new Set([exactOriginal, exactOriginal?.includes(pin.evidence) ? undefined : pin.evidence]
    .filter((line): line is string => Boolean(line)))];
  return {
    who, what: figures.what, when, whenDate: pin.due, catch: figures.adjusted(catchInText),
    figures: figures.figures, previous, previousOn, changedAt: pin.revisedAt, originals,
    inlineWhen: figures.adjusted(inlineWhen), toYou: pin.kind === 'question_to_me' && Boolean(pin.who) && !pin.uncertain,
  };
}

export function hasLedgerContent(pin: DisplayRow, lang: Language, original?: string): boolean {
  if (pin.kind === 'words') return /[\p{L}\p{N}]/u.test(pin.text);
  const { what, when, who } = presentPin(pin, lang, original);
  const line = [what, when, who].filter(Boolean).join(' ');
  return /[\p{L}\p{N}]/u.test(line) && !(pin.kind === 'number' && /^[\p{N}\p{P}\s]+$/u.test(line));
}

export function kindLabel(copy: Copy, kind: PinKind): string {
  return ({
    request: copy.pinRequest, deadline: copy.pinDeadline, number: copy.pinNumber, name: copy.pinName,
    condition: copy.pinCondition, correction: copy.pinCorrection, question_to_me: copy.pinQuestion,
  })[kind];
}

export function sourceLabel(copy: Copy, source: string): string {
  if (source === 'on_device') return copy.sourceDevice;
  if (source === 'in_cloud') return copy.sourceCloud;
  return copy.sourceRules;
}

export function rowTime(at: number, lang: Language, seconds = false): HTMLTimeElement {
  const date = new Date(at);
  const time = element('time', undefined, new Intl.DateTimeFormat(lang, {
    hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined, hourCycle: 'h23',
  }).format(date));
  time.dateTime = date.toISOString();
  return time;
}

function dateLabel(iso: string, lang: Language): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(iso)) return undefined;
  const date = new Date(`${iso}T00:00:00Z`);
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== iso) return undefined;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ja-JP', {
    weekday: 'short', day: 'numeric', month: lang === 'ja' ? 'long' : 'short', timeZone: 'UTC',
  }).format(date).replace(/,/gu, '').replace(/\(/gu, '（').replace(/\)/gu, '）');
}

interface ValueOptions {
  language?: Language;
  includeChangedAt?: boolean;
  onTerm?: (term: string, opener: HTMLElement) => void;
}

function correctionLabel(view: PinView, copy: Copy, lang: Language, includeChangedAt = true): HTMLElement | undefined {
  if (!view.previous) return undefined;
  const changed = element('span', 'changed pin-changed', copy.pinChanged);
  changed.lang = lang;
  if (includeChangedAt && view.changedAt !== undefined) changed.append(' ', rowTime(view.changedAt, lang));
  const correction = element('span', 'row-correction');
  correction.append(element('del', 'pin-previous', keepUnitsTogether(view.previous)), ' ', changed);
  return correction;
}

function renderWhat(node: HTMLElement, view: PinView, lang: Language, onTerm?: (term: string, opener: HTMLElement) => void): void {
  const tokens: (Span & { kind: 'figure' | 'date' | 'term'; term?: string })[] =
    view.figures.map((figure) => ({ ...figure, kind: 'figure' }));
  if (view.inlineWhen) tokens.push({ ...view.inlineWhen, kind: 'date' });
  if (onTerm) {
    for (const entry of findTerms(view.what, lang)) {
      const range = findSpan(view.what, entry.term, lang);
      if (range && tokens.every((token) => !overlaps(token, range))) tokens.push({ ...range, kind: 'term', term: entry.term });
    }
  }
  tokens.sort((left, right) => left.start - right.start);

  function appendRange(target: HTMLElement, start: number, end: number): void {
    let position = start;
    for (const token of tokens) {
      const from = Math.max(position, token.start);
      const to = Math.min(end, token.end);
      if (from >= to) continue;
      target.append(keepUnitsTogether(view.what.slice(position, from)));
      const text = keepUnitsTogether(view.what.slice(from, to));
      if (token.kind === 'date') target.append(element('mark', undefined, text));
      else if (token.kind === 'figure') target.append(element('strong', 'figure', text));
      else if (token.term && onTerm && from === token.start && to === token.end) {
        const term = token.term;
        const trigger = element('a', 'term term-inline', text);
        trigger.href = '#term-hint';
        trigger.setAttribute('aria-haspopup', 'dialog');
        trigger.addEventListener('click', (event) => {
          event.preventDefault();
          onTerm(term, trigger);
        });
        target.append(trigger);
      } else target.append(text);
      position = to;
    }
    target.append(keepUnitsTogether(view.what.slice(position, end)));
  }

  if (!view.catch) {
    appendRange(node, 0, view.what.length);
    return;
  }
  const { start, end } = view.catch;
  const marked = element('span', 'catch pin-condition-text');
  appendRange(node, 0, start);
  appendRange(marked, start, end);
  node.append(marked);
  appendRange(node, end, view.what.length);
}

interface RowParts<T extends HTMLElement> {
  who: T;
  what: T;
  when: T;
}

function rowParts<T extends 'span' | 'p'>(tag: T, view: PinView, copy: Copy, lang: Language, options: ValueOptions): RowParts<HTMLElementTagNameMap[T]> {
  const who = element(tag, 'row-who');
  if (view.who) who.append(element('strong', undefined, view.toYou ? copy.pinYou : view.who));
  const what = element(tag, 'row-what');
  renderWhat(what, view, options.language ?? lang, options.onTerm);
  const when = element(tag, 'row-when');
  if (view.when && !view.inlineWhen) when.append(element('mark', undefined, keepUnitsTogether(view.when)));
  if (view.whenDate && view.whenDate !== view.when) {
    const localized = dateLabel(view.whenDate, lang);
    if (localized) {
      const time = element('time', undefined, localized);
      time.dateTime = view.whenDate;
      const small = element('small', 'row-date');
      small.append(time);
      if (when.childNodes.length) when.append(' ');
      when.append(small);
    }
  }
  const correction = correctionLabel(view, copy, lang, options.includeChangedAt);
  if (correction) {
    (view.previousOn === 'when' ? when : what).append(' ', correction);
  }
  for (const node of [who, what, when]) node.lang = options.language ?? lang;
  if (view.toYou) who.lang = lang;
  when.querySelector('small')?.setAttribute('lang', lang);
  return { who, what, when };
}

export function appendPinValue(container: HTMLElement, view: PinView, copy: Copy, lang: Language, options: ValueOptions = {}): void {
  const { who, what, when } = rowParts('span', view, copy, lang, options);
  const content = [who, what, when].filter((part) => part.textContent);
  for (const part of content) {
    if (part !== content[0]) container.append(' ');
    container.append(part);
  }
}

export function pinValueText(view: PinView, copy: Copy, lang: Language): string {
  const previous = view.previous
    ? `${copy.pinChanged} (${copy.recordPrevious} ${view.previous})` : '';
  const date = view.whenDate && view.whenDate !== view.when ? dateLabel(view.whenDate, lang) : undefined;
  const who = view.toYou ? copy.pinYou : view.who;
  const when = view.inlineWhen ? undefined : view.when;
  const question = when ? /[?？]$/u.exec(view.what)?.[0] : undefined;
  const text = [who, question ? view.what.slice(0, -1) : view.what, when].filter(Boolean).join(' ');
  return [text + (question ?? ''), date ? '(' + date + ')' : '', previous].filter(Boolean).join(' ');
}

export function originalWords(copy: Copy, texts: readonly string[], language?: Language): HTMLDetailsElement {
  const details = element('details', 'original');
  details.append(element('summary', undefined, copy.originalWords));
  for (const text of texts) {
    const line = element('p', undefined, text);
    if (language) line.lang = language;
    details.append(line);
  }
  return details;
}

interface LedgerRowOptions {
  translation?: TranslationControl;
  copy: Copy;
  lang: Language;
  conversationLanguage?: Language;
  original?: string;
  includeKind?: boolean;
  includeOriginal?: boolean;
  includeChangedAt?: boolean;
  onTerm?: ValueOptions['onTerm'];
  onOriginal?: () => void;
  onRemove?: () => void;
  verdict?: string;
  parts?: PartInteraction;
  showParts?: boolean;
}

let originalPanelSequence = 0;

export function renderLedgerHead(copy: Copy): HTMLElement {
  const columns = element('div', 'ledger-head');
  columns.setAttribute('aria-hidden', 'true');
  columns.append(element('span'), element('span', '', copy.liveColumnWho), element('span', '', copy.liveColumnWhat), element('span', '', copy.liveColumnWhen));
  return columns;
}

export function pinPartControls(
  pin: RowPin, interaction: PartInteraction, lang: Language, conversationLanguage: Language, original?: string,
  view = presentPin(pin, conversationLanguage, original),
): HTMLElement | undefined {
  const slots = interaction.slots.map((slot) => {
    if (slot.kind !== 'correction') return slot;
    const figure = slot.correctedKind === 'number' && view.figures.map(({ start, end }) => view.what.slice(start, end))
      .find((text) => extractNumbers(text, conversationLanguage).some(({ value }) => value === slot.value));
    return { ...slot, text: figure || slot.text, previous: slot.previous ?? pin.previous };
  });
  return renderWhichPart({ ...interaction, slots }, lang, conversationLanguage, original ?? pin.evidence, {
    who: view.who, what: view.what, when: view.when, whenDate: view.whenDate, figures: pin.numbers,
    previous: pin.previous, catch: pin.condition ?? pin.negationText,
  });
}

export function renderLedgerRow(pin: DisplayRow, {
  copy, lang, conversationLanguage = lang, original, includeKind = true, includeOriginal = true, includeChangedAt, onTerm,
  onOriginal, onRemove, verdict, parts, showParts, translation,
}: LedgerRowOptions): HTMLLIElement {
  const view: PinView = pin.kind === 'words'
    ? { what: pin.text, originals: [pin.text], figures: [], toYou: false }
    : presentPin(pin, conversationLanguage, original);
  const row = element('li', `row pin-${pin.kind}`);
  const label = pin.kind === 'words' ? helpMessages[lang].wordsRow : kindLabel(copy, pin.kind) + (pin.uncertain ? ' ?' : '');
  const time = rowTime(pin.at, lang);
  const speaker = pin.speaker ? element('span', 'row-speaker', pin.speaker === 'me' ? copy.me : copy.remote) : undefined;
  let panel: HTMLElement | undefined;
  if (includeKind) {
    const kind = element('div', 'row-kind', label);
    kind.append(' ', time);
    if (speaker) kind.append(' ', speaker);
    if (includeOriginal && view.originals.length) {
      const details = originalWords(copy, view.originals, conversationLanguage);
      details.className = 'row-disclosure';
      const summary = details.querySelector('summary')!;
      summary.className = 'row-kind row-summary';
      summary.replaceChildren(element('span', 'row-kind-label', label), time);
      if (verdict) summary.append(element('span', 'verdict', verdict));
      if (speaker) summary.append(speaker);
      summary.setAttribute('aria-label', [label, time.textContent, verdict, copy.liveShowWhatSaid].filter(Boolean).join(lang === 'ja' ? '、' : ', '));
      panel = element('div', 'row-original-panel');
      panel.id = `pin-original-${++originalPanelSequence}`;
      panel.hidden = true;
      summary.setAttribute('aria-controls', panel.id);
      panel.append(...Array.from(details.children).filter((child) => child !== summary));
      if (onRemove) panel.append(button(copy.liveRemovePin, onRemove, 'button link-button'));
      const originalPanel = panel;
      details.addEventListener('toggle', () => { originalPanel.hidden = !details.open; });
      summary.addEventListener('click', () => { if (!details.open) onOriginal?.(); });
      row.append(details);
    } else {
      if (verdict) kind.append(element('span', 'verdict', verdict));
      row.append(kind);
    }
  }
  const { who, what, when } = rowParts('p', view, copy, lang, { language: conversationLanguage, includeChangedAt, onTerm });
  row.append(who, what, when);
  if (panel && onTerm) {
    const terms = new Set(Array.from(what.querySelectorAll('.term-inline'), (link) => link.textContent ?? ''));
    for (const term of terms) {
      const fullSize = button(term, () => onTerm(term, fullSize), 'term term-link');
      fullSize.setAttribute('aria-haspopup', 'dialog');
      panel.append(fullSize);
    }
  }
  const source = pin.kind === 'words' ? undefined : pin.inferenceSource;
  if (source || (!includeKind && includeOriginal && view.originals.length)) {
    const tools = element('div', 'row-tools');
    if (source) {
      const sources = practiceRecapMessages[lang];
      const tag = element('small', 'row-source source-badge', source === 'on_device' ? sources.deviceSource : sources.cloudSource);
      tag.dataset.source = source;
      tools.append(tag);
    }
    if (!includeKind && includeOriginal && view.originals.length) tools.append(originalWords(copy, view.originals, conversationLanguage));
    row.append(tools);
  }
  if (parts) {
    const partControls = pin.kind === 'words' ? renderWhichPart(parts, lang, conversationLanguage, pin.text, { what: pin.text })
      : pinPartControls(pin, parts, lang, conversationLanguage, original, view);
    if (partControls) {
      if (showParts) {
        partControls.classList.add('which-part-inline');
        row.append(partControls);
      } else panel?.append(partControls);
    }
  }
  if (translation) {
    const said = original ?? (pin.kind === 'words' ? pin.text : pin.evidence);
    const plain = pin.kind === 'words' ? said : plainRestatement(said, [pin], conversationLanguage, pin);
    const control = translation(said, plain);
    if (panel) panel.insertBefore(control, panel.querySelector(':scope > button, :scope > .which-part'));
    else row.append(control);
  }
  if (panel) row.append(panel);
  return row;
}
