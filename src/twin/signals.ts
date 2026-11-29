import { findTerms } from '../dict';
import type { Language, Pin } from '../rules';
import type { TwinFeature, TwinLine } from './types';

const creditWindowMs = 15_000;

export function twinLine(
  text: string, language: Language, pins: readonly Pin[], at: number,
  isUnknown?: (termId: string) => boolean,
): TwinLine {
  const termIds = findTerms(text, language).map(({ id }) => id);
  const long = language === 'ja'
    ? Array.from(text.trim()).length >= 40
    : (text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0) >= 20;
  const present: Record<TwinFeature, boolean> = {
    number: pins.some((pin) => pin.kind === 'number' || Boolean(pin.numbers?.length)),
    name: pins.some((pin) => pin.kind === 'name' || Boolean(pin.who)),
    deadline: pins.some((pin) => pin.kind === 'deadline' || Boolean(pin.due || pin.dueText)),
    condition: pins.some((pin) => pin.kind === 'condition' || Boolean(pin.condition || pin.negated)),
    correction: pins.some((pin) => pin.kind === 'correction' || Boolean(pin.previous)),
    unknown_word: isUnknown ? termIds.some(isUnknown) : false,
    long_sentence: long,
    question_to_me: pins.some((pin) => pin.kind === 'question_to_me' && Boolean(pin.who) && !pin.uncertain),
  };
  const features = (Object.keys(present) as TwinFeature[]).filter((feature) => present[feature]);
  return { at, features, termIds };
}

export function recentTwinLines<T extends TwinLine>(lines: readonly T[], at: number): T[] {
  return lines.filter((line) => line.at <= at && line.at >= at - creditWindowMs);
}
