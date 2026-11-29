import type { TranslationLanguage } from '../ai/guard';
import type { ReplyKind } from '../ai/prompts';
import type { Pair } from '../i18n/interpreter-lines';
import type { Language } from '../rules';
import { isPlain, plainReplyMeaning } from './plain';
import type { Reply, Template } from './types';

export const ask = (line: Pair): Template => ['ask', line];
export const answer = (line: Pair): Template => ['answer', line];
export const accept = (line: Pair): Template => ['accept', line];
export const decline = (line: Pair): Template => ['decline', line];

const pick = (pair: Pair, language: Language): string => pair[language === 'ja' ? 1 : 0];

/** A ready-made reply for a listener who hears `from` and reads `to`; in plain English mode `to` is `from`. */
export function reply(template: Template, from: Language, to: TranslationLanguage, keep?: true, means?: string): Reply {
  const [kind, line] = template;
  const meaning = means ?? (isPlain(from, to) ? plainReplyMeaning(kind, line) : pick(line, to === 'ja' ? 'ja' : 'en'));
  return { kind, say: pick(line, from), means: meaning, ...(keep ? { keep } : {}) };
}

const figure = /\d+(?:[.,:]\d+)*/gu;

function sound(candidate: Reply, heard: string, from: Language): boolean {
  const say = candidate.say.trim();
  const means = candidate.means.trim();
  if (!say || !means || say.length > 140 || means.length > 240 || /[\r\n]/u.test(say + means)) return false;
  const letters = say.match(/\p{L}/gu) ?? [];
  const wanted = from === 'ja' ? /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u : /\p{Script=Latin}/u;
  if (!letters.length || letters.filter((letter) => wanted.test(letter)).length / letters.length < 0.8) return false;
  const known = heard.normalize('NFKC').toLowerCase();
  // A model may not invent a time, an amount or a name for the listener (blanks are for them to fill).
  if ((say.normalize('NFKC').match(figure) ?? []).some((item) => !known.includes(item))) return false;
  if (from === 'en') {
    for (const match of say.matchAll(/(?<=[a-z,;]\s)[A-Z][a-z]+/gu)) {
      if (match[0] !== 'I' && !known.includes(match[0].toLowerCase())) return false;
    }
  }
  return true;
}

/** A model's replies, kept only when they are short, in the speaker's language and invent no figure or name. */
export function checkedReplies(replies: readonly Reply[], heard: string, from: Language): Reply[] {
  const seen = new Set<string>();
  return replies.filter((item) => sound(item, heard, from) && !seen.has(item.say.toLowerCase()) && Boolean(seen.add(item.say.toLowerCase()))).slice(0, 3);
}

const startsWith = (word: RegExp, say: string): boolean => word.test(say);

/** A model's "answer" that starts with Yes or No fills the yes or no place, not a third place beside it. */
function placeOf(next: Reply, merged: readonly Reply[]): ReplyKind {
  if (next.kind === 'answer' && startsWith(/^yes\b/iu, next.say) && merged.some((item) => item.kind === 'accept')) return 'accept';
  if (next.kind === 'answer' && startsWith(/^no\b/iu, next.say) && merged.some((item) => item.kind === 'decline')) return 'decline';
  return next.kind;
}

/**
 * Puts a model's checked replies into the rule replies: a reply of the same kind takes the same place (so the
 * list does not jump while someone reads it), a new kind is added after them, and a `keep` reply stays.
 */
export function mergeReplies(instant: readonly Reply[], model: readonly Reply[], limit = 3): Reply[] {
  const merged = instant.map((item) => ({ ...item }));
  const replaced = new Set<number>();
  for (const next of model) {
    if (merged.some((item) => item.say.toLowerCase() === next.say.toLowerCase())) continue;
    const kind = placeOf(next, merged);
    const slot = merged.findIndex((item, index) => item.kind === kind && !item.keep && !replaced.has(index));
    if (slot >= 0) { merged[slot] = { kind, say: next.say, means: next.means }; replaced.add(slot); }
    else if (merged.length < limit) merged.push({ kind, say: next.say, means: next.means });
  }
  return merged.slice(0, limit);
}
