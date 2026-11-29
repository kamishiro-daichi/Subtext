import { extractPins, type Language, type Pin, type RuleContext } from '../rules';
import { trimPhrase } from '../rules/matching';

const writtenWith = /(?<![\p{L}\p{N}_/])w\/\s*(?=\p{L})/giu;
const department = /\bwith\s+(legal|finance|engineering|security|operations)(?=\s*(?:[,.!?]|$)|\s+(?:before|after|once|until|by)\b)/giu;
const timingClause = /\b(?:before|after)\s+(?:i|you|he|she|it|we|they)\s+[\p{L}][^,;.!?]*/iu;
const sentenceEnd = /(?<=[。！？!?])\s*|\r?\n|(?<!\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|vs))\.\s+(?=[\p{L}])/giu;
const englishSeparators = /(?<!\d),|,(?!\d)|[;；]|\s+(?:and|then)\s+/giu;
const japaneseSeparators = /[、，;；]|(?<!\d),|,(?!\d)/gu;

function deadlineSubject(pin: Pin, language: Language): string {
  const date = pin.dueText;
  const index = date ? pin.evidence.indexOf(date) : -1;
  if (!date || index < 0) return '';
  let before = pin.evidence.slice(0, index);
  let after = pin.evidence.slice(index + date.length);
  if (language === 'en') {
    before = before.replace(/\b(?:no later than|by|before|until|on|at)\s+(?:the\s+)?$/iu, '');
    if (/^\s*(?:due|deadline(?:\s+is)?)\s*$/iu.test(before)) before = '';
  } else {
    after = after.replace(/^\s*(?:まで(?:に)?|必着)/u, '');
    if (/^\s*です[.。]?\s*$/u.test(after)) after = '';
  }
  const combined = (before + after).replace(/[ \t]+([,，、;；.!?])/gu, '$1').replace(/[ \t]{2,}/gu, ' ');
  return trimPhrase(language === 'en' ? combined.replace(/^let(?:['’]s| us)\s+/iu, '') : combined);
}

function hasAction(pins: readonly Pin[], language: Language): boolean {
  return pins.some((pin) => pin.kind === 'request' || pin.kind === 'question_to_me' ||
    (pin.kind === 'deadline' && Boolean(deadlineSubject(pin, language))));
}

function sentencePins(sentence: string, language: Language, context: RuleContext): Pin[] {
  const whole = extractPins(sentence, language, context);
  if (whole.some(({ kind }) => kind === 'correction')) return whole;

  const markers = [...sentence.matchAll(language === 'en' ? englishSeparators : japaneseSeparators)];
  const result: Pin[] = [];
  let start = 0;
  for (const [index, marker] of markers.entries()) {
    const next = marker.index + marker[0].length;
    const right = extractPins(sentence.slice(next, markers[index + 1]?.index), language, context);
    if (!hasAction(right, language)) continue;
    const left = extractPins(sentence.slice(start, marker.index), language, context);
    if (!hasAction(left, language)) continue;
    let hasDate = [...left, ...right].some(({ dueText }) => dueText);
    const following = markers[index + 1];
    // A comma can introduce a time modifier for the action on its left.
    if (!hasDate && following && /^[,，、]$/u.test(following[0])) {
      const qualifier = extractPins(
        sentence.slice(following.index + following[0].length, markers[index + 2]?.index), language, context,
      );
      hasDate = qualifier.some((pin) => pin.kind === 'deadline' && pin.dueText && !deadlineSubject(pin, language));
    }
    if (!hasDate) continue;
    // Keep a dependent if/when clause with the action it qualifies.
    if (left.some(({ kind }) => kind === 'condition') && !left.some(({ kind }) => kind === 'request')) continue;
    result.push(...left);
    start = next;
  }
  return start ? [...result, ...extractPins(sentence.slice(start), language, context)] : whole;
}

function sentenceCase(text: string): string {
  return text.replace(/^[a-z]/u, (letter) => letter.toUpperCase());
}

const DATED_KINDS = new Set<Pin['kind']>(['request', 'question_to_me', 'deadline']);

/**
 * A written correction of a day ("Sorry, I mean Wednesday, not Thursday") revises the earlier point
 * that named the old day, as the ledger does in a live conversation, so the request shows the day
 * that now holds and the old one struck through. A correction with no matching point stays its own row.
 */
function applyDateCorrections(pins: readonly Pin[], language: Language): Pin[] {
  const result: Pin[] = [];
  const same = (a?: string, b?: string) => Boolean(a && b) && a!.trim().toLocaleLowerCase(language) === b!.trim().toLocaleLowerCase(language);
  for (const pin of pins) {
    if (pin.kind === 'correction' && pin.previousSlot === 'due' && pin.previous && pin.due) {
      const target = result.findLastIndex((row) => DATED_KINDS.has(row.kind) && same(row.dueText, pin.previous));
      if (target !== -1) {
        const row = result[target];
        result[target] = { ...row, due: pin.due, dueText: pin.dueText, previous: row.dueText, previousSlot: 'due' };
        continue;
      }
    }
    result.push(pin);
  }
  return result;
}

export function messagePins(text: string, language: Language, context: RuleContext): Pin[] {
  const options = { ...context, now: context.now ?? new Date() };
  const pins = text.split(sentenceEnd).flatMap((sentence) => sentencePins(sentence, language, options));
  return applyDateCorrections(pins.flatMap((pin) => {
    if (pin.kind === 'deadline') {
      const belongsToAction = pins.some((other) => (other.kind === 'request' || other.kind === 'question_to_me') &&
        other.evidence === pin.evidence && other.dueText === pin.dueText);
      if (belongsToAction) return [];
      const subject = deadlineSubject(pin, language);
      return [{ ...pin, ...(subject ? { what: language === 'en' ? sentenceCase(subject) : subject } : {}) }];
    }
    if (language !== 'en' || pin.kind !== 'request' || !pin.what) return [pin];
    const what = sentenceCase(pin.what.replace(writtenWith, 'with ')
      .replace(department, (_match, group: string) => 'with ' + sentenceCase(group)));
    const condition = timingClause.exec(what)?.[0].trim();
    return [{ ...pin, what, ...(condition ? { condition } : {}) }];
  }), language);
}
