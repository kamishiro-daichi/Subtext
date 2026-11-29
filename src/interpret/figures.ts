import { extractClockTimes, extractDate, extractNumbers, type Language } from '../rules';
import { englishMeasurementUnits } from '../rules/en/quantities';
import type { TranslationLanguage } from '../ai/guard';
import { japaneseCorrection, readbackPair, plainReadback } from '../i18n/interpreter-lines';
import { isPlain } from './plain';
import { ask, reply } from './replies';
import type { Reply } from './types';

/** The times, dates and amounts in a line, as they were said. `was` is what a correction replaced. */
export interface Figures { facts: string[]; was: string[] }

const unitAfter = new RegExp(`^\\s*(?:%|percent|per cent|dollars?|euros?|pounds?|yen|people|guests?|students?|seats?|items?|copies|minutes?|hours?|days?|weeks?|months?|years?|${englishMeasurementUnits})(?![\\p{L}\\p{N}])`, 'iu');

const correctionWords: Record<Language, RegExp> = {
  en: /\b(?:actually|i mean|sorry|no wait|wait no|make that|rather|scratch that|correction|change that to)\b/iu,
  ja: japaneseCorrection,
};
const sentenceEnd = /[.,;:!?]+$/u;
const properNames = /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|june|july|august|september|october|november|december)\b/giu;
const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
// What was replaced is named without its preposition: "3:30, not 7 pm", not "not at 7 pm".
const bare = (word: string): string => word.replace(/^(?:at|by|on|until|around|before|after)\s+/iu, '');

type Kind = 'clock' | 'date' | 'amount';
interface Found { start: number; end: number; evidence: string; kind: Kind }

/** Every time, date and amount in the line with where it sits, unsorted and possibly nested. */
function findAll(text: string, language: Language): Found[] {
  const lower = text.toLowerCase();
  const found: Found[] = [];
  const add = (start: number, evidence: string, kind: Kind) => {
    // "3 pm." at the end of a sentence is the time "3 pm": the sentence's full stop is not part of it.
    const word = evidence.trim().replace(sentenceEnd, '');
    if (word && start >= 0) found.push({ start, end: start + word.length, evidence: word, kind });
  };
  for (const clock of extractClockTimes(text, language)) add(clock.index, clock.evidence, 'clock');
  const date = extractDate(text, language);
  // "at 7 pm" is found as a date with a time of day: it is a clock time when it corrects or is corrected by one.
  if (date) add(lower.indexOf(date.evidence.toLowerCase()), date.evidence, extractClockTimes(date.evidence, language).length ? 'clock' : 'date');
  for (const number of extractNumbers(text, language)) {
    // An amount is read back with its unit: "25 dollars", not "25".
    const unit = language === 'en' ? unitAfter.exec(text.slice(number.index + number.evidence.length)) : null;
    add(number.index, unit ? number.evidence + unit[0] : number.evidence, 'amount');
  }
  return found;
}

/** Drops a figure that sits inside a longer one, so "3 pm" inside "Friday at 3 pm" counts once. */
function outermost(found: readonly Found[]): Found[] {
  const inside = (item: Found, index: number) => found.some((other, at) => at !== index && other.start <= item.start && other.end >= item.end &&
    (other.end - other.start > item.end - item.start || at < index));
  return found.filter((item, index) => !inside(item, index)).sort((a, b) => a.start - b.start);
}

/**
 * The times, dates and amounts in a line, as they were said, in order. When the speaker corrects themselves
 * ("at 3, actually 3:30") only the last of that kind is kept and the first is `was`.
 */
export function figures(text: string, language: Language): Figures {
  const lower = text.toLowerCase();
  const alone = outermost(findAll(text, language));
  const replaced = alone.filter((item, index) => {
    const next = alone.slice(index + 1).find((other) => other.kind === item.kind);
    return next && correctionWords[language].test(lower.slice(item.end, next.start));
  });
  const written = (items: readonly Found[]) => [...new Set(items.map(({ evidence }) =>
    language === 'en' ? evidence.replace(properNames, capital) : evidence))];
  const facts = written(alone.filter((item) => !replaced.includes(item))).slice(0, 2);
  return { facts: facts.length > 1 ? facts.map(bare) : facts, was: written(replaced).slice(-1).map(bare) };
}

/** A readback: asks the speaker to confirm the time, date or amount exactly as it was said. */
export function readback(found: Figures, from: Language, to: TranslationLanguage, onlyIfCorrected = false): Reply | null {
  if (!found.facts.length || (onlyIfCorrected && !found.was.length)) return null;
  const line = readbackPair(from, found.facts.join(', '), found.facts.join('、'), found.was[0]);
  return reply(ask(line), from, to, true, isPlain(from, to) ? plainReadback : undefined);
}
