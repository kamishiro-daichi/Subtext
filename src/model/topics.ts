import { jaTopicCue } from '../rules/ja/topic';
import type { Language, LedgerPin } from '../rules/types';

/**
 * Group pins by topic (docs/MEMORY.md section 5): memory is organised at event boundaries, so the
 * memo splits where the speaker paused for a while or said they were moving on.
 */
export const TOPIC_PAUSE_MS = 30_000;

const cues: Record<Language, RegExp> = {
  en: /^(?:(?:ok(?:ay)?|alright|so)[,\s]+)?(?:next|moving on|one more thing|another thing|on another note|now,? about|also,)\b/iu,
  ja: jaTopicCue,
};

export function topicIndex(pins: readonly Pick<LedgerPin, 'at' | 'evidence'>[], lang: Language): number[] {
  const order = pins.map((pin, index) => ({ pin, index })).sort((a, b) => a.pin.at - b.pin.at);
  const result = new Array<number>(pins.length).fill(0);
  let topic = 0;
  let previous: number | undefined;
  for (const { pin, index } of order) {
    if (previous !== undefined && (pin.at - previous > TOPIC_PAUSE_MS || cues[lang].test(pin.evidence.trim()))) topic++;
    result[index] = topic;
    previous = pin.at;
  }
  return result;
}
