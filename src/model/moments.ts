import type { Stakes } from './help';

/**
 * "Went by fast" (docs/MEMORY.md section 3): a state of the moment, never a judgement of the person.
 * Pure: the caller supplies times in milliseconds and the model's numbers for the pin's key slot.
 */
export type FastReason = 'press' | 'overflow' | 'crowded';

export const PRESS_WINDOW_MS = 15_000;
export const CROWD_WINDOW_MS = 4_000;
/** Backlog above this adds at least 0.6 log-odds of missing (gamma = 0.3 in docs/MODEL.md). */
export const BACKLOG_HIGH = 2;

export interface MomentInput {
  /** When the pin's line ended. */
  at: number;
  /** "What was that?" presses during the conversation. */
  pressesAt: readonly number[];
  /** Presses that ended with "I asked, and got it" for this pin. */
  resolved?: boolean;
  /** Miss probability of the pin's key slot when it was heard. */
  keyMiss?: number;
  /** The understanding target for the line (`chooseHelp` threshold). */
  target?: number;
  backlog?: number;
  /** When the other key pins of the conversation ended. */
  otherKeyPinsAt: readonly number[];
}

export function wentByFast(input: MomentInput): FastReason | undefined {
  const { at, pressesAt, resolved, keyMiss, target, backlog = 0, otherKeyPinsAt } = input;
  if (!resolved && pressesAt.some((time) => time >= at && time - at <= PRESS_WINDOW_MS)) return 'press';
  if (keyMiss !== undefined && target !== undefined && keyMiss > 1 - target && backlog >= BACKLOG_HIGH) return 'overflow';
  if (otherKeyPinsAt.some((time) => time !== at && Math.abs(time - at) <= CROWD_WINDOW_MS)) return 'crowded';
  return undefined;
}

export interface MomentPin {
  id: string;
  at: number;
  stakes: Stakes;
  fast?: FastReason;
  confirmed?: boolean;
}

/** At most one item to confirm per memo (docs/FEEDBACK_SAFETY.md): the highest stakes, then the earliest. */
export function oneToConfirm(pins: readonly MomentPin[]): string | undefined {
  const open = pins.filter((pin) => pin.fast && !pin.confirmed);
  open.sort((a, b) => b.stakes - a.stakes || a.at - b.at);
  return open[0]?.id;
}
