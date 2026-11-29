import { jaRolePatterns } from './ja/role';
import type { Language } from './types';

/**
 * What a line is for, when its job is social rather than informational (docs/THEORY.md, A1 and A5):
 * a greeting expects a short answer, an opener announces a request. Explains the line, never the speaker.
 */
export type LineRole = 'greeting' | 'opener';

const patterns: Record<Language, Record<LineRole, RegExp>> = {
  en: {
    greeting: /^(?:hey|hi|hello|morning|good (?:morning|afternoon|evening))?[\s,!.]*(?:how(?:'s| is) it going|how are you(?: doing)?|how(?:'s| have) you been|what's up|how was your (?:weekend|day|morning)|how's your (?:day|week) going)(?=\s*(?:today|lately|these days)?\s*(?:[?!.,]|$))/iu,
    opener: /\b(?:(?:have|got) a (?:minute|sec(?:ond)?)|do you have a (?:minute|sec(?:ond)?)|can i (?:ask you something|grab you|steal you)|quick question|can i run something by you)\b/iu,
  },
  ja: jaRolePatterns,
};

export function lineRole(text: string, lang: Language): LineRole | undefined {
  const line = text.normalize('NFKC').trim();
  if (patterns[lang].opener.test(line)) return 'opener';
  if (patterns[lang].greeting.test(line)) return 'greeting';
  return undefined;
}
