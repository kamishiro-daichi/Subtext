import type { ReplyKind } from '../ai/prompts';
import type { Pair } from '../i18n/interpreter-lines';

/** One thing the listener could say back, and what it means in the language they read. */
export interface Reply {
  kind: ReplyKind;
  say: string;
  means: string;
  /** A model's reply must not replace this one. */
  keep?: true;
}

/** A ready-made reply: its kind and its sentence in both languages. */
export type Template = readonly [kind: ReplyKind, line: Pair];

/** What the other person is doing with the line. */
export type Act = 'social' | 'question' | 'request' | 'invite' | 'offer' | 'check' | 'instruction' | 'statement';

export interface Insight {
  act: Act;
  /** The part of the line the replies are for, as it was said. */
  focus: string;
  replies: Reply[];
  /** The dictionary's usual meaning of an expression in the line. */
  note: { phrase: string; usually: string } | null;
  /** Plain English mode only: one or two sentences on what the line is and what to remember from it. */
  plain: string | null;
}
