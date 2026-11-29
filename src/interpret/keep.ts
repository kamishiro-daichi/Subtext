import { extractPins, type Language } from '../rules';
import { figures } from './figures';
import type { Act } from './types';

/**
 * Watch mode: following a video or a lecture, where nobody waits for a reply. What is worth holding on to is
 * pinned in a list that stays on screen, so the listener does not have to keep it in their head while the speaker
 * goes on. It is built from the small words a listener's ear loses first, because one of them turns a sentence
 * around: a "not", an "unless", an "only", a "moved to"; then every time, date and amount exactly as it was said,
 * and every line that tells the listener to do something. Rules only; nothing is summarised or invented, and each
 * item shows the words it came from.
 */
export interface KeepItem {
  kind: 'not' | 'condition' | 'change' | 'limit' | 'figure' | 'task';
  /** The thing to keep, in the speaker's own words. */
  keep: string;
  /** The words around it, so a bare "25 percent" still says what it was about. Empty when `keep` is the line. */
  said: string;
}

const CONTEXT = 110;

/** The stretch of the line around `word`, cut at word boundaries, with "…" where something was left out. */
function around(line: string, word: string): string {
  const text = line.replace(/\s+/gu, ' ').trim();
  if (text.length <= CONTEXT) return text;
  const at = Math.max(0, text.toLowerCase().indexOf(word.toLowerCase()));
  const start = Math.max(0, Math.min(at - CONTEXT / 2, text.length - CONTEXT));
  const cut = text.slice(start, start + CONTEXT).replace(start ? /^\S*\s/u : /^/u, '').replace(start + CONTEXT < text.length ? /\s\S*$/u : /$/u, '');
  return `${start ? '…' : ''}${cut}${start + CONTEXT < text.length ? '…' : ''}`;
}

const told: readonly Act[] = ['instruction', 'request'];
const PER_LINE = 4;

// A change of plan, and a word that narrows what was said. Each is kept with the few words that follow it.
const changeCue = /\b(?:(?:(?:has|have|was|were|is|are|been|got)\s+){0,2}(?:moved|changed|rescheduled|switched|postponed|pushed back|brought forward|cancell?ed|called off|replaced|closed|sold out|out of order)|no longer|not anymore|instead of|rather than)\b(?:\s+\S+){0,6}/iu;
const limitCue = /\b(?:only|except(?: for)?|apart from|at least|at most|up to|no more than|no later than|no earlier than|not until|as long as)\b(?:\s+\S+){1,4}/iu;

// Where: "room 204", "gate B12". A listener who hears the time but loses the place arrives at the wrong door.
const placeCue = /\b(?:room|gate|building|hall|floor|seat|platform|terminal|lab|table|aisle|exit|desk|window|counter)\s+[A-Z]?\d{1,4}[A-Z]?(?![\p{L}\p{N}])/iu;
// A speaker who names the wrong answer on purpose: "the 14th, not the 15th".
const contrastCue = /,\s*not\s+(?:the\s+|a\s+|an\s+)?\S+(?:\s+\S+){0,2}/iu;

/** The words a cue starts, as they were said. */
function cued(line: string, cue: RegExp): string | null {
  // A cue keeps a few words after it, but not into the next clause: "closed on Monday and the test is" stops at "and".
  const found = cue.exec(line)?.[0].replace(/\s+(?:and|but|so|because|which|that|then|or|while)\b.*$/iu, '').replace(/^[,;]\s*/u, '').replace(/[,;].*$/u, '').replace(/[.,;:!?]+$/u, '').trim();
  return found && found.length < line.trim().length ? found : found ?? null;
}

/** "Not" and "unless": the existing rules already find them, with the words that carry them (AGENTS rule 10). */
function turns(line: string, from: Language): KeepItem[] {
  const items: KeepItem[] = [];
  for (const pin of extractPins(line, from)) {
    if (pin.negationText) items.push({ kind: 'not', keep: pin.negationText, said: around(line, pin.negationText) });
    if (pin.condition && pin.condition !== pin.negationText) items.push({ kind: 'condition', keep: pin.condition, said: around(line, pin.condition) });
  }
  return items;
}

export function keepItems(text: string, from: Language, act: Act, focus: string): KeepItem[] {
  const line = text.trim();
  if (!line) return [];
  const items = turns(line, from);
  if (from === 'en') {
    for (const [kind, cue] of [['change', changeCue], ['limit', limitCue], ['figure', placeCue], ['not', contrastCue]] as const) {
      const words = cued(line, cue)?.replace(/^,\s*/u, '');
      if (words) items.push({ kind, keep: words, said: words.length >= line.length ? '' : around(line, words) });
    }
  }
  const { facts, was } = figures(line, from);
  facts.forEach((fact, index) => items.push({
    kind: 'figure',
    keep: index === facts.length - 1 && was[0] ? `${fact} (not ${was[0]})` : fact,
    said: fact.length >= line.length ? '' : around(line, fact),
  }));
  // A line that tells the listener to do something is kept whole, unless something from it already shows it.
  if (!items.length && told.includes(act)) items.push({ kind: 'task', keep: around(focus || line, ''), said: '' });
  const seen = new Set<string>();
  const lowered = items.map(({ keep }) => keep.toLowerCase());
  // An item that sits wholly inside another ("Monday" inside "is closed on Monday") would only repeat it.
  return items.filter((_item, index) => !seen.has(lowered[index]!) && !lowered.some((other, at) => at !== index && other.length > lowered[index]!.length && other.includes(lowered[index]!)) && Boolean(seen.add(lowered[index]!))).slice(0, PER_LINE);
}
