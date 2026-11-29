import { englishRules } from './en';
import { japaneseRules } from './ja';
import { extractClockTimes, extractNumbers, reviseWeekday, type NumberMatch } from './normalize';
import type { Language, LedgerPin, Pin, PinKind, Speaker } from './types';

const CORRECTION_WINDOW_MS = 30_000;
const kindOrder: readonly PinKind[] = ['question_to_me', 'request', 'condition', 'deadline', 'number', 'name', 'correction'];

type Slot = NonNullable<Pin['previousSlot']>;
type PinSource = { text: string; lang: Language };
type DisplayFields = Pick<LedgerPin, 'displayText' | 'numberText'>;

function languageOf(text: string): Language {
  return /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(text) ? 'ja' : 'en';
}

function isVocative(name: Pin, source: PinSource): boolean {
  const rules = source.lang === 'ja' ? japaneseRules : englishRules;
  const text = source.text.trim();
  if (!text.toLowerCase().startsWith(name.evidence.toLowerCase()) || !rules.isQuestion(text)) return false;
  const following = text.slice(name.evidence.length);
  if (/^\s*[,、，:：]/u.test(following)) return true;
  if (source.lang === 'ja') return /^\s*(?:は|って)?\s*(?:どう|どこ|どれ|何)/u.test(following);
  return /^\s+(?:what|how|where|when|why|who|do|did|can|could|will|would|are|is)\b/iu.test(following);
}

function numberSpans(text: string, values: readonly number[] | undefined, lang: Language, dueText?: string): NumberMatch[] {
  if (!values?.length) return [];
  const dueStart = dueText ? text.indexOf(dueText) : -1;
  const candidates = extractNumbers(text, lang).filter((span) =>
    dueStart === -1 || span.index < dueStart || span.index >= dueStart + (dueText?.length ?? 0));
  const matches = candidates.flatMap((_, index) => {
    const group = candidates.slice(index, index + values.length);
    return group.length === values.length && values.every((value, item) => value === group[item].value) ? [group] : [];
  });
  return matches.length === 1 ? matches[0] : [];
}

function spokenNumbers(spans: readonly NumberMatch[], lang: Language): string {
  return spans.map((span) => span.evidence).join(lang === 'ja' ? '、' : ', ');
}

/** Projects the atomic rule signals of one utterance into a single ledger row. */
function projectPin<T extends Pin>(pins: readonly T[], source?: PinSource): (T & DisplayFields) | undefined {
  const names = pins.filter((pin) => pin.kind === 'name');
  const visibleNames = source ? names.filter((pin) => !isVocative(pin, source)) : names;
  let primary: T | undefined;
  for (const kind of kindOrder) {
    primary = kind === 'name' ? visibleNames[0] : pins.find((pin) => pin.kind === kind);
    if (primary) break;
  }
  if (!primary) return undefined;
  const presentation = primary as Pin & DisplayFields;
  const request = pins.find((pin) => pin.kind === 'request');
  const clock = pins.find((pin) => pin.clock);
  const due = pins.find((pin) => pin.kind === 'deadline');
  const number = pins.find((pin) => pin.kind === 'number');
  const condition = pins.find((pin) => pin.kind === 'condition');
  const lang = source?.lang ?? languageOf(primary.evidence);
  const dueText = primary.dueText ?? request?.dueText ?? due?.dueText;
  const amounts = primary.numbers ?? number?.numbers;
  const quantities = numberSpans(number?.evidence ?? primary.evidence, amounts, lang, dueText);
  const spoken = spokenNumbers(quantities, lang);
  const otherNames = primary.kind === 'name' && visibleNames.length > 1
    ? visibleNames.map((pin) => pin.evidence).join(' · ') : undefined;
  return {
    ...primary,
    who: primary.who ?? request?.who ?? visibleNames[0]?.who,
    what: primary.what ?? request?.what,
    due: primary.due ?? request?.due ?? due?.due,
    dueText,
    clock: primary.clock ?? clock?.clock,
    clockText: primary.clockText ?? clock?.clockText,
    numbers: amounts,
    condition: primary.condition ?? condition?.condition,
    negated: primary.negated ?? condition?.negated,
    negationText: primary.negationText ?? request?.negationText ?? condition?.negationText,
    previous: primary.previous ?? due?.previous,
    previousSlot: primary.previousSlot ?? due?.previousSlot,
    displayText: presentation.displayText ?? otherNames,
    numberText: presentation.numberText ?? (spoken || undefined),
  };
}

function correctionSlot(pin: Pin): Slot | undefined {
  if (pin.due || (pin.dueText && !pin.clock)) return 'due';
  if (pin.clock) return 'clock';
  if (pin.numbers?.length) return 'numbers';
  if (pin.who) return 'who';
  if (pin.condition) return 'condition';
  if (pin.what) return 'what';
  return undefined;
}

function displaySlot(pin: Pin & DisplayFields, slot: Slot): string | undefined {
  if (slot === 'due') return pin.dueText ?? pin.due;
  if (slot === 'clock') return pin.clockText ?? pin.clock;
  if (slot === 'numbers') return pin.numberText ?? pin.numbers?.join(', ');
  return pin[slot];
}

function matchingSlot(pin: Pin, correction: Pin, slot: Slot): boolean {
  if (slot === 'numbers') return Boolean(pin.numbers?.length && pin.numbers.length === correction.numbers?.length);
  if (slot === 'what') return Boolean((pin.kind === 'request' || pin.kind === 'question_to_me') && pin.what);
  return Boolean(displaySlot(pin, slot));
}

function swap(text: string | undefined, previous: string, next: string): string | undefined {
  return text?.replace(previous, () => next);
}

function swapNumericText(text: string, values: readonly number[], replacements: readonly string[], lang: Language, dueText?: string): string {
  const spans = numberSpans(text, values, lang, dueText);
  let updated = text;
  for (let index = spans.length - 1; index >= 0; index -= 1) {
    const span = spans[index];
    updated = updated.slice(0, span.index) + replacements[index] + updated.slice(span.index + span.evidence.length);
  }
  return updated;
}

function revise<T extends LedgerPin>(pin: T, correction: Pin, slot: Slot, time: number, lang: Language): T {
  const originalDisplay = pin.displayText ?? pin.evidence;
  const previous = displaySlot(pin, slot)!;
  const next = displaySlot(correction, slot)!;
  const displayText = swap(originalDisplay, previous, next);
  const what = swap(pin.what, previous, next);
  const change = { previous, previousSlot: slot, revisedAt: time, displayText, condition: swap(pin.condition, previous, next),
    correctionAcrossSentences: correction.correctionAcrossSentences };
  switch (slot) {
    case 'due': {
      const inherited = pin.due && pin.dueText && correction.dueText
        ? reviseWeekday(pin.due, pin.dueText, correction.dueText) : undefined;
      const due = inherited ?? correction.due;
      if (due === pin.due && next === previous) return pin;
      return { ...pin, ...change, what, due, dueText: correction.dueText,
        clock: correction.clock ?? pin.clock, clockText: correction.clockText ?? pin.clockText };
    }
    case 'clock': {
      if (pin.clock === correction.clock && next === previous) return pin;
      return { ...pin, ...change, what, clock: correction.clock, clockText: correction.clockText,
        dueText: swap(pin.dueText, previous, next) };
    }
    case 'numbers': {
      if (pin.numbers?.every((number, index) => number === correction.numbers?.[index])) return pin;
      const values = correction.numbers ?? [];
      const spans = numberSpans(correction.evidence, values, lang);
      const replacements = spans.length ? spans.map((span) => span.evidence) : values.map(String);
      const amount = spokenNumbers(spans, lang) || values.join(', ');
      const sourceValues = pin.numbers ?? [];
      const oldSpans = numberSpans(originalDisplay, sourceValues, lang, pin.dueText);
      const text = oldSpans.length ? swapNumericText(originalDisplay, sourceValues, replacements, lang, pin.dueText) : amount;
      function replaceAmounts(field?: string): string | undefined {
        if (!field) return field;
        const updated = swapNumericText(field, sourceValues, replacements, lang, pin.dueText);
        const ambiguous = updated === field && extractNumbers(field, lang).some((span) => sourceValues.includes(span.value));
        return ambiguous ? undefined : updated;
      }
      return {
        ...pin, ...change, previous: spokenNumbers(oldSpans, lang) || previous,
        numbers: correction.numbers, numberText: amount, displayText: text,
        what: replaceAmounts(pin.what), condition: replaceAmounts(pin.condition),
      };
    }
    case 'who': return next === previous ? pin : { ...pin, ...change, what, who: correction.who };
    case 'condition': {
      if (next === previous && pin.negated === correction.negated) return pin;
      return {
        ...pin, ...change, what: pin.kind === 'condition' ? correction.what : what,
        condition: correction.condition, negated: correction.negated,
      };
    }
    case 'what': return next === previous ? pin : { ...pin, ...change, what: correction.what };
  }
}

/** Adds at most one row per utterance, or revises a recent row while keeping its identity. */
export function applyPins(
  ledger: readonly LedgerPin[], pins: readonly Pin[], time: number, speaker?: Speaker, source?: PinSource,
): LedgerPin[] {
  const result = [...ledger];
  const projected = projectPin(pins.filter((pin) => pin.kind !== 'correction'), source);
  const correction = pins.findLast((pin) => pin.kind === 'correction');
  const lang = source?.lang ?? languageOf(correction?.evidence ?? projected?.evidence ?? '');
  const newRow = projected ? { ...projected, id: `${time}:${ledger.length}:0`, at: time, speaker } : undefined;
  if (!correction) {
    if (newRow) result.push(newRow);
    return result;
  }
  const slot = correctionSlot(correction);
  if (slot) {
    // In “Friday, actually Thursday”, the new utterance supplies its own reference.
    const previous = correction.previous ?? newRow?.previous;
    let previousNumbers = slot === 'numbers' && previous
      ? extractNumbers(previous, lang).map(({ value }) => value) : [];
    if (slot === 'numbers' && previous && previousNumbers.length === 0) {
      // Scales such as “40K” are quantities only with the unit in the spoken clause.
      const matching = extractNumbers(correction.evidence, lang)
        .filter(({ evidence }) => evidence === previous).map(({ value }) => value);
      previousNumbers = [...new Set(matching)];
    }
    const previousTime = slot === 'clock' && previous
      ? extractClockTimes(previous, lang, { bareHour: true })[0] : undefined;
    const matchesPrevious = (row: LedgerPin) => !previous ||
      displaySlot(row, slot)?.toLocaleLowerCase(lang) === previous.toLocaleLowerCase(lang) ||
      (previousTime && row.clock && (previousTime.value === row.clock || (!previousTime.explicitPeriod &&
        Number(previousTime.value.slice(0, 2)) % 12 === Number(row.clock.slice(0, 2)) % 12 &&
        previousTime.value.slice(2) === row.clock.slice(2)))) ||
      (previousNumbers.length > 0 && row.numbers?.length === previousNumbers.length &&
        previousNumbers.every((number, index) => row.numbers?.[index] === number));
    if (newRow && !newRow.previous && matchingSlot(newRow, correction, slot) && matchesPrevious(newRow)) {
      result.push(revise(newRow, correction, slot, time, lang));
      return result;
    }
    const match = result.findLastIndex((row) => {
      const age = time - (row.revisedAt ?? row.at);
      return row.kind !== 'correction' && age >= 0 && age <= CORRECTION_WINDOW_MS
        && matchingSlot(row, correction, slot) && matchesPrevious(row);
    });
    if (match !== -1) {
      result[match] = revise(result[match], correction, slot, time, lang);
      return result;
    }
    if (newRow?.previous) {
      const value = displaySlot(newRow, slot);
      result.push({ ...newRow, revisedAt: time, displayText: value ? swap(newRow.evidence, newRow.previous, value) : newRow.displayText });
      return result;
    }
  }
  const fallback = projectPin([correction], source)!;
  result.push({ ...fallback, id: `${time}:${ledger.length}:0`, at: time, speaker });
  return result;
}

function matchesLegacyCorrection(row: LedgerPin, correction: LedgerPin): boolean {
  if (row.revisedAt !== correction.at) return false;
  const slot = correctionSlot(correction);
  if (slot === 'numbers') return row.numbers?.join('|') === correction.numbers?.join('|');
  return Boolean(slot && displaySlot(row, slot) === displaySlot(correction, slot));
}


function restoreLegacyDisplay<T extends LedgerPin>(row: T, group: readonly T[], lang: Language): T {
  if (row.displayText) return row;
  const revised = group.reduce<T | undefined>((latest, pin) => {
    if (pin.revisedAt === undefined || !pin.previous) return latest;
    return latest?.revisedAt !== undefined && latest.revisedAt >= pin.revisedAt ? latest : pin;
  }, undefined);
  if (!revised || revised.revisedAt === undefined || !revised.previous) return row;
  const { previous, revisedAt } = revised;
  if (revised.kind === 'number' && row.id !== revised.id) {
    // Older builds changed the number sibling without updating its request text.
    const oldNumbers = extractNumbers(previous, lang).map((span) => span.value);
    if (oldNumbers.length && oldNumbers.length === revised.numbers?.length) {
      return revise({ ...row, numbers: oldNumbers, numberText: undefined }, revised, 'numbers', revisedAt, lang);
    }
  }
  const slot = correctionSlot(revised);
  const current = slot && displaySlot(revised, slot);
  if (!current) return row;
  return {
    ...row, previous, previousSlot: slot, revisedAt,
    what: swap(row.what, previous, current),
    condition: swap(row.condition, previous, current),
    displayText: swap(row.evidence, previous, current),
  };
}

/** Displays old IndexedDB rows together by utterance without rewriting stored data. */
export function consolidateSavedPins<T extends LedgerPin>(pins: readonly T[], lang: Language): T[] {
  const batches = new Map<string, T[]>();
  for (const pin of pins) {
    const batch = /^\d+:\d+(?=:\d+$)/u.exec(pin.id)?.[0] ?? pin.id;
    const group = batches.get(batch);
    if (group) group.push(pin);
    else batches.set(batch, [pin]);
  }
  const result: T[] = [];
  for (const group of batches.values()) {
    if (group.length === 1 && group[0].kind !== 'correction') {
      result.push(restoreLegacyDisplay(group[0], group, lang));
      continue;
    }
    const correction = group.findLast((pin) => pin.kind === 'correction');
    const regular = group.filter((pin) => pin.kind !== 'correction');
    const source = regular.find((pin) => pin.kind !== 'name')?.evidence;
    const row = projectPin(regular, source ? { text: source, lang } : undefined);
    if (row) {
      result.push(restoreLegacyDisplay(row, group, lang));
    } else if (correction && !result.some((pin) => matchesLegacyCorrection(pin, correction))) {
      result.push(correction);
    }
  }
  return result;
}
