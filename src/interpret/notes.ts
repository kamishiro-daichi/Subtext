import { findTermSpans } from '../dict';
import { plainOffer } from '../i18n/interpreter-lines';
import type { TranslationLanguage } from '../ai/guard';
import type { Language } from '../rules';
import { isPlain } from './plain';
import type { Insight, Reply } from './types';

export interface PhraseNote { note: Insight['note']; offer: Reply | null }

const nothing: PhraseNote = { note: null, offer: null };

/**
 * What an expression in an English line usually means, from the dictionary: in Japanese for a listener who reads
 * Japanese, in plain English for a listener who reads English. Explains the expression, never the person (rule 12).
 */
export function phraseNote(text: string, from: Language, to: TranslationLanguage): PhraseNote {
  const plain = isPlain(from, to);
  if (from !== 'en' || (to !== 'ja' && !plain)) return nothing;
  const spans = findTermSpans(text, 'en').filter(({ entry }) => entry.kind === 'phrase' && (plain || entry.ja));
  // The longest expression is the most specific; later wins a tie.
  const span = spans.reduce<typeof spans[number] | undefined>((best, item) =>
    !best || item.end - item.start >= best.end - best.start ? item : best, undefined);
  const entry = span?.entry;
  const usually = plain ? entry?.gloss : entry?.ja;
  if (!span || !entry || !usually) return nothing;
  const offerMeans = plain ? plainOffer : entry.offerJa;
  const offer: Reply | null = entry.offer && offerMeans ? { kind: 'ask', say: entry.offer, means: offerMeans, keep: true } : null;
  return { note: { phrase: text.slice(span.start, span.end), usually }, offer };
}
