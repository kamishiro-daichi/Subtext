import { plainActs, plainBlank, plainKinds, plainMeaning, type Pair } from '../i18n/interpreter-lines';
import type { ReplyKind } from '../ai/prompts';
import type { TranslationLanguage } from '../ai/guard';
import type { Language } from '../rules';
import type { Act } from './types';

/**
 * Plain English mode: the other person speaks English and the listener reads English too. Nothing is translated;
 * the screen says what each line is, what to remember from it, and what each reply does.
 */
export function isPlain(from: Language, to: TranslationLanguage): boolean {
  return from === 'en' && to === 'en';
}

/** What a ready-made reply does, in a few words. A blank in the sentence is for the listener to fill. */
export function plainReplyMeaning(kind: ReplyKind, line: Pair): string {
  const meaning = plainMeaning.get(line) ?? plainKinds[kind];
  return line[0].includes('…') ? `${meaning} ${plainBlank}` : meaning;
}

/** The first thing the listener reads about a line: what it is, and the time, day or amount to remember. */
export function plainLine(act: Act, figures: { facts: readonly string[]; was: readonly string[] }): string | null {
  const remember = figures.facts.length
    ? `Remember: ${figures.facts.join(', ')}${figures.was.length ? ` (not ${figures.was[0]})` : ''}.` : '';
  if (act === 'statement' && !remember) return null;
  return [plainActs[act], remember].filter(Boolean).join(' ');
}

const figure = /\d+(?:[.,:]\d+)*/gu;
const figuresIn = (text: string): Set<string> => new Set(text.normalize('NFKC').match(figure) ?? []);

/**
 * A model's plain-English restatement of a line, kept only when it is short and its figures are exactly the line's:
 * it may not add a time or an amount, and it may not drop one.
 */
export function checkedRestatement(restated: string, heard: string): string | null {
  const text = restated.replace(/\s+/gu, ' ').trim();
  if (!text || text.length > 200) return null;
  const said = figuresIn(heard);
  const kept = figuresIn(text);
  if ([...kept].some((item) => !said.has(item)) || [...said].some((item) => !kept.has(item))) return null;
  return text;
}
