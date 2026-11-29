import type { Pin } from '../rules';
import { withoutJapaneseHonorific } from '../rules/ja/names';
import type { Slot } from './loads';
import { missProbability, type ListenerPosterior } from './listener';

export type HelpLevel = 0 | 1 | 2 | 3;
export type HelpPreference = 'less' | 'normal' | 'more';
export type HelpTarget = number;
export type Stakes = 0.3 | 0.6 | 1;

export const HELP_TARGETS: Readonly<Record<HelpPreference, HelpTarget>> = { less: 0.72, normal: 0.76, more: 0.84 };

/**
 * Value-of-information rule (docs/THEORY.md 2.4, docs/MODELS_SURVEY.md section 5): suggest a line to ask
 * only when the stakes of the line times the chance it is still missed after plain help exceed the cost
 * of asking. At stakes 0.6 this equals the earlier trigger (plain understanding below 0.6).
 */
export const ASK_COST = 0.24;

export function shouldAsk(stakes: Stakes, missAfterPlainHelp: number): boolean {
  // Small talk (stakes 0.3) never asks: the memo can correct it later, so acting now and waiting
  // for a correction is worth more than asking (Nguyen-Hien et al. 2026).
  return stakes >= 0.6 && stakes * missAfterPlainHelp > ASK_COST;
}

export interface HelpDecision {
  level: HelpLevel;
  threshold: number;
  probabilities: readonly [number, number, number, number];
  likelyLost?: Slot;
  requiresRepair: boolean;
}

interface HelpOptions {
  target?: HelpTarget;
  stakes?: Stakes;
  backlog?: number;
  uncertainty?: boolean;
}

export function lineStakes(pins: readonly Pin[], ownName?: string): Stakes {
  const comparableName = (name?: string) => name && withoutJapaneseHonorific(name.normalize('NFKC').trim())
    .replace(/^(?:mr|mrs|ms|dr|prof)\.\s+/iu, '').toLowerCase();
  const own = comparableName(ownName);
  const request = pins.filter(({ kind }) => kind === 'request');
  const addressed = pins.some(({ kind, uncertain }) => kind === 'question_to_me' && !uncertain);
  if (addressed || (own && request.some((pin) =>
    Boolean(pin.due || pin.dueText || pin.clock) && comparableName(pin.who) === own))) return 1;
  const hasFigures = pins.some((pin) => pin.kind === 'number' || pin.kind === 'deadline' ||
    pin.due || pin.dueText || pin.clock || pin.numbers?.length);
  return request.length && hasFigures ? 0.6 : 0.3;
}

export function chooseHelp(posterior: ListenerPosterior, slots: readonly Slot[], {
  target = HELP_TARGETS.normal, stakes = 0.3, backlog = 0, uncertainty = true,
}: HelpOptions = {}): HelpDecision {
  const threshold = target + (0.86 - target) * stakes;
  const probabilities: [number, number, number, number] = [1, 1, 1, 1];
  let level: HelpLevel = 0;
  let highestMiss = -1;
  let likelyLost: Slot | undefined;
  let plainMean = 1;
  for (const slot of slots) {
    const contextual = { dimension: slot.dimension, load: slot.load, backlog };
    const withGloss = { ...contextual, load: slot.load * (slot.dimension === 'words' ? 0.3 : 0.71) };
    const plain = { ...contextual, load: slot.load * 0.25 };
    const miss = missProbability(posterior, contextual, uncertainty);
    const original = 1 - miss;
    const glossed = 1 - missProbability(posterior, withGloss, uncertainty);
    probabilities[0] *= original;
    probabilities[1] *= original; // H1 draws attention without reducing load.
    probabilities[2] *= glossed;
    probabilities[3] *= 1 - missProbability(posterior, plain, uncertainty);
    plainMean *= 1 - missProbability(posterior, plain, false);
    if (original < threshold) {
      if (glossed < threshold) level = 3;
      else if (level < 2) level = 2;
    }
    if (miss > highestMiss) {
      likelyLost = slot;
      highestMiss = miss;
    }
  }
  return { level, threshold, probabilities, likelyLost, requiresRepair: shouldAsk(stakes, 1 - plainMean) };
}

export function displayedHelp(decision: HelpDecision, requestedReason: boolean): HelpLevel {
  // A listener who asks to replay may explicitly see the attention cue.
  return requestedReason && decision.level === 0 && decision.likelyLost ? 1 : decision.level;
}
