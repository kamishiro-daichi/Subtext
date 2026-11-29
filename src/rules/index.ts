import { englishRules } from './en';
import { japaneseRules } from './ja';
import { trimPhrase } from './matching';
import { extractClockTimes, extractDate, extractNumbers, normalizeNumbers, type DateMatch } from './normalize';
import type { ClockMatch, CorrectionCue, Language, LanguageRules, Pin, RuleContext } from './types';

export { applyPins, consolidateSavedPins } from './ledger';
export { extractClockTimes, extractDate, extractNumbers, normalizeNumbers } from './normalize';
export { PIN_KINDS } from './types';
export type { ClockMatch, Language, LedgerPin, Pin, PinKind, RuleContext, Speaker } from './types';

const languages: Record<Language, LanguageRules> = { en: englishRules, ja: japaneseRules };

function confidence(cues: number, slots: number, correction = false): number {
  return Math.min(1, (25 + 26 * cues + 12 * slots + (correction ? 8 : 0)) / 100);
}

function deadlineFields(date: DateMatch | undefined): Pick<Pin, 'due' | 'dueText'> {
  return date ? { due: date.value, dueText: date.evidence } : {};
}

function clockFields(clock: ClockMatch | undefined): Pick<Pin, 'clock' | 'clockText'> {
  return clock ? { clock: clock.value, clockText: clock.evidence } : {};
}

function removeDate(text: string, date: DateMatch | undefined): string {
  if (!date) return text;
  const offset = text.indexOf(date.evidence);
  if (offset === -1) return text;
  return `${text.slice(0, offset)} ${text.slice(offset + date.evidence.length)}`;
}

function isChatter(text: string, lang: Language): boolean {
  if (lang === 'ja') {
    return /^(?:(?:はい|うん|うーん|えーと|えっと|あの|そうですね|なるほど|そうです|そう|ええ)[\s、。！？!?]*)+$/u.test(text);
  }
  return /^(?:(?:um|uh|no|okay|ok|yes|yep|yeah|right|sure|got it)\b[\s,.!?;:-]*)+$/iu.test(text);
}

function extractClause(text: string, lang: Language, context: RuleContext): Pin[] {
  if (!text || isChatter(text, lang)) return [];
  const rules = languages[lang];
  const names = rules.names(text, context);
  const clock = extractClockTimes(text, lang)[0];
  const times = clockFields(clock);
  const primaryDate = extractDate(text, lang, context.now);
  const request = rules.request(text, names, primaryDate?.evidence);
  const date = primaryDate ?? (clock ? { evidence: clock.evidence } : undefined);
  const due = date && rules.isDeadline(text, date.evidence, request !== undefined) ? date : undefined;
  const who = names[0]?.evidence;
  const negationText = request !== undefined ? rules.requestNegation?.(text) : undefined;
  const pins: Pin[] = [];
  if (request !== undefined) {
    pins.push({
      kind: 'request', evidence: text, who, what: request || undefined, ...deadlineFields(due), ...times,
      ...(negationText ? { negated: true, negationText } : {}),
      confidence: confidence(1, Number(Boolean(request)) + Number(Boolean(who)) + Number(Boolean(due))),
    });
  }
  if (due) pins.push({ kind: 'deadline', evidence: text, ...deadlineFields(due), ...times, confidence: confidence(1, 1) });
  const amountText = due || lang === 'en' ? rules.removeTimes(removeDate(text, due)) : text;
  const numbers = normalizeNumbers(rules.removeReferences(amountText), lang);
  if (numbers.length) pins.push({ kind: 'number', evidence: text, numbers, ...times, confidence: confidence(1, 1) });
  for (const name of names) {
    pins.push({ kind: 'name', evidence: name.evidence, who: name.evidence, confidence: confidence(1, 1) });
  }
  const condition = rules.condition(text, request !== undefined);
  if (condition) {
    pins.push({
      kind: 'condition', evidence: text, condition: condition.clause, negated: condition.negated,
      what: condition.predicate, negationText: condition.negationText, ...times,
      confidence: confidence(1, 1 + Number(Boolean(condition.predicate))),
    });
  }
  const addressee = names.find((name) => name.own && name === names[0]);
  const addressed = Boolean(addressee && rules.isQuestion(text));
  const uncertain = !names.length && rules.isOpenQuestion(text);
  if (addressed || uncertain) {
    pins.push({
      kind: 'question_to_me', evidence: text, who: addressee?.evidence, what: request || undefined,
      ...(negationText ? { negated: true, negationText } : {}),
      ...deadlineFields(due), ...times, uncertain, confidence: confidence(addressed ? 2 : 1, Number(Boolean(request))),
    });
  }
  return pins;
}

function extractCorrectedClause(text: string, lang: Language, context: RuleContext, cue: CorrectionCue): Pin[] {
  const rules = languages[lang];
  const before = trimPhrase(text.slice(0, cue.offset));
  const after = trimPhrase(text.slice(cue.end));
  const replacement = trimPhrase(cue.current ?? (cue.replacement && lang === 'en' ? before : after));
  const previous = trimPhrase(cue.previous ?? (cue.replacement && lang === 'en' ? after : before));
  const date = extractDate(replacement, lang, context.now, true);
  const clock = extractClockTimes(replacement, lang, { bareHour: Boolean(cue.clock) })[0];
  const names = rules.names(replacement, context);
  const what = rules.request(replacement, names, date?.evidence) || rules.replacementTask(replacement);
  const condition = rules.condition(replacement);
  const numbers = cue.clock ? []
    : normalizeNumbers(rules.removeReferences(rules.removeTimes(removeDate(replacement, date))), lang);
  const effectiveCondition = date || clock || numbers.length || names.length ? undefined : condition;
  const paired = Boolean(cue.previous && cue.current) || cue.replacement;
  const oldDate = paired && date ? extractDate(previous, lang, context.now, true) : undefined;
  const oldClock = paired && clock ? extractClockTimes(previous, lang, { bareHour: true })[0] : undefined;
  const oldName = paired && names.length ? rules.names(previous, context)[0]?.evidence : undefined;
  const oldNumbers = paired && numbers.length ? extractNumbers(rules.removeReferences(previous), lang) : [];
  const previousSlot = oldDate ? 'due' : oldClock ? 'clock' : oldNumbers.length ? 'numbers' : oldName ? 'who'
    : paired && previous ? effectiveCondition ? 'condition' : 'what' : undefined;
  const oldValue = oldDate?.evidence ?? oldClock?.evidence
    ?? (oldNumbers.length ? oldNumbers.map(({ evidence }) => evidence).join(lang === 'ja' ? '、' : ', ') : undefined)
    ?? oldName ?? (previousSlot ? previous : undefined);
  if (!cue.explicit && !paired && !date && !clock && !numbers.length && !names.length && !effectiveCondition && !what) {
    return extractClause(text, lang, context);
  }
  const correctedClock = clock && oldClock && extractClockTimes(before, lang).length
    ? before.replace(oldClock.evidence, () => clock.evidence) : undefined;
  const correction: Pin = {
    kind: 'correction', evidence: paired ? text : text.slice(cue.offset).trim(), ...deadlineFields(date), ...clockFields(clock),
    numbers: numbers.length ? numbers : undefined, who: names[0]?.evidence,
    what: effectiveCondition?.predicate ?? (what || (paired ? correctedClock ?? replacement : undefined)),
    condition: effectiveCondition?.clause, negated: effectiveCondition?.negated,
    previous: oldValue, previousSlot,
    correctionAcrossSentences: paired && /[.!?。！？]\s*$/u.test(text.slice(0, cue.offset)) || undefined,
    confidence: confidence(1, Number(Boolean(date || clock || numbers.length || names.length || effectiveCondition || what)), true),
  };
  const previousNumbers = new Set(oldNumbers.map(({ value }) => value));
  if (oldClock && !extractClockTimes(before, lang).length) {
    for (const number of normalizeNumbers(oldClock.evidence, lang)) previousNumbers.add(number);
  }
  let earlier = extractClause(before, lang, context).flatMap((pin) => {
    if (!previousNumbers.size || pin.kind !== 'number') return [pin];
    const numbers = pin.numbers?.filter((number) => !previousNumbers.has(number));
    return numbers?.length ? [{ ...pin, numbers }] : [];
  });
  if ((previousSlot === 'who' && oldName) || (lang === 'en' && paired)) {
    const changedName = oldName?.toLocaleLowerCase(lang);
    earlier = earlier.filter((pin) => pin.kind !== 'name' || pin.who?.toLocaleLowerCase(lang) !== changedName);
    const present = new Set(earlier.filter((pin) => pin.kind === 'name').map((pin) => pin.who));
    for (const { evidence } of rules.names(text, context)) {
      if (evidence.toLocaleLowerCase(lang) !== changedName && !present.has(evidence)) {
        earlier.push({ kind: 'name', evidence, who: evidence, confidence: confidence(1, 1) });
      }
    }
  }
  if (date && oldDate) {
    earlier = earlier.map((pin) => {
      const scheduledAction = lang === 'en' && (pin.kind === 'request' || pin.kind === 'question_to_me') &&
        pin.evidence.includes(oldDate.evidence);
      return pin.due || scheduledAction ? {
        ...pin, ...deadlineFields(date), previous: oldDate.evidence, previousSlot: 'due',
      } : pin;
    });
    if (!earlier.some((pin) => pin.kind === 'deadline') && rules.isDeadline(text, date.evidence, Boolean(what))) {
      earlier.push({ kind: 'deadline', evidence: text, ...deadlineFields(date), previous: oldDate.evidence, previousSlot: 'due', confidence: confidence(1, 1) });
    }
  }
  return [...earlier, correction];
}

const repairContinuation = /^(?:sorry\s*,|actually\b|scratch that\b|i (?:meant|mean)\b)/iu;

/** Keeps adjacent English sentences together only when the second repairs a typed value in the first. */
export function groupEnglishRepairs(text: string, segments: readonly string[], context: RuleContext): string[] {
  const grouped: string[] = [];
  let previousStart = 0;
  let cursor = 0;
  for (const sentence of segments) {
    const start = text.indexOf(sentence, cursor);
    cursor = start + sentence.length;
    if (grouped.length && repairContinuation.test(sentence)) {
      const pair = text.slice(previousStart, cursor);
      const repair = englishRules.correction(pair, context);
      if (repair?.replacement && repair.previous && repair.end > start) {
        grouped[grouped.length - 1] = pair;
        continue;
      }
    }
    grouped.push(sentence);
    previousStart = start;
  }
  return grouped;
}

/** Takes final text and preserves literal spans as evidence. Cue matching does not require punctuation. */
export function extractPins(text: string, lang: Language, context: RuleContext = {}): Pin[] {
  const rules = languages[lang];
  const now = context.now ?? new Date();
  const segments = text.split(/(?<=[。！？!?])\s*|\r?\n/gu).flatMap((segment) =>
    segment.split(/(?<=\b[aApP]\.[mM]\.)\s+(?=\p{Lu})/u)
      .flatMap((part) => part.split(/(?<!\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|vs|[ap]\.m))\.\s+(?=[\p{L}])/giu)))
    .map((segment) => segment.trim()).filter(Boolean);
  const sentences = lang === 'en' ? groupEnglishRepairs(text, segments, context) : segments;
  return sentences.flatMap((sentence) => {
    const correction = rules.correction(sentence, context);
    return correction
      ? extractCorrectedClause(sentence, lang, { ...context, now }, correction)
      : extractClause(sentence, lang, { ...context, now });
  });
}
