import type { TranslationLanguage } from '../ai/guard';
import { lines } from '../i18n/interpreter-lines';
import { readJapanese } from '../rules/ja/situations';
import type { Language } from '../rules';
import { readEnglish } from './english';
import { figures, readback } from './figures';
import { phraseNote } from './notes';
import { isPlain, plainLine } from './plain';
import { reply } from './replies';
import type { Act, Insight, Reply, Template } from './types';

/**
 * Reads one line (or the lines of one turn) for the listener who hears it in `from` and reads in `to`, with no
 * model: the replies are ready at once, offline, and the same every time. A model, when the device has one, only
 * improves them afterwards (`mergeReplies`). In plain English mode (`from` and `to` both English) nothing is
 * translated: the screen says what the line is, what to remember from it, and what each reply does.
 */
export function understand(text: string, from: Language, to: TranslationLanguage): Insight {
  const plainMode = isPlain(from, to);
  const unread: Insight = { act: 'statement', focus: text.trim(), replies: [], note: null, plain: null };
  if (!text.trim() || (to === from && !plainMode) || (to !== 'en' && to !== 'ja')) return unread;

  const { act, focus, templates } = read(text, from);
  const spoken = figures(text, from);
  const readbackReply = readsBack(act, spoken, from, to);
  const { note, offer } = phraseNote(text, from, to);
  // The expression's own question suits something said to the listener, not a question to answer.
  const phraseOffer = act === 'question' || act === 'social' || act === 'check' ? null : offer;

  const replies = templates.map((template) => reply(template, from, to));
  return {
    act, focus, note,
    replies: arrange(act, replies, phraseOffer, readbackReply),
    plain: plainMode ? plainLine(act, spoken) : null,
  };
}

interface Reading { act: Act; focus: string; templates: readonly Template[] }

function read(text: string, from: Language): Reading {
  if (from === 'ja') {
    const { act, replies } = readJapanese(text);
    return { act, focus: text.trim(), templates: replies.map(([kind, key]) => [kind, lines[key]] as const) };
  }
  return readEnglish(text) ?? { act: 'statement', focus: text.trim(), templates: [] };
}

const readBackAlways: readonly Act[] = ['statement', 'request', 'instruction', 'offer'];

/** A day in an invitation ("how about Thursday") needs no readback; a time that was corrected does. */
function readsBack(act: Act, spoken: ReturnType<typeof figures>, from: Language, to: TranslationLanguage): Reply | null {
  if (readBackAlways.includes(act)) return readback(spoken, from, to);
  return act === 'invite' ? readback(spoken, from, to, true) : null;
}

/**
 * Orders the replies, at most three: a readback of a time or amount takes the place of the generic "tell me more"
 * on a request or instruction, and on a plain statement it comes first because it is the only thing to say.
 */
function arrange(act: Act, replies: readonly Reply[], phraseOffer: Reply | null, readbackReply: Reply | null): Reply[] {
  const asking = replies.filter(({ kind }) => kind === 'ask');
  const answering = replies.filter(({ kind }) => kind !== 'ask');
  const ordered = act === 'statement' ? [phraseOffer, readbackReply, ...replies]
    : readbackReply ? [...answering, phraseOffer, readbackReply, ...asking]
      : [...replies, phraseOffer];
  const seen = new Set<string>();
  return ordered.filter((item): item is Reply => item !== null && !seen.has(item.say) && Boolean(seen.add(item.say))).slice(0, 3);
}
