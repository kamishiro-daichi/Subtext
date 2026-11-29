import type { ListenerPosterior } from './listener';

export interface ListenerSnapshot {
  at: number;
  means: ListenerPosterior['means'];
}

const day = 86_400_000;

export function takeSnapshot(history: readonly ListenerSnapshot[], means: ListenerPosterior['means'], at: number): ListenerSnapshot[] {
  if (!Number.isFinite(at) || at < 0 || history.some((point) => Math.floor(point.at / day) === Math.floor(at / day))) {
    return [...history];
  }
  const { m, words, figures, logic, changes, pace } = means;
  const numeric = { m, words, figures, logic, changes, pace };
  if (!Object.values(numeric).every(Number.isFinite)) return [...history];
  return [...history, { at, means: numeric }].sort((first, second) => first.at - second.at);
}

export function referenceSnapshot(history: readonly ListenerSnapshot[], at: number): ListenerSnapshot | undefined {
  const usable = history.filter((point) => point.at <= at - 7 * day).sort((first, second) => first.at - second.at);
  const comparison = usable.findLast((point) => point.at <= at - 28 * day) ?? usable[0];
  return comparison;
}
