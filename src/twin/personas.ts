import { personaListener } from '../model/listener';
import { createTwin, type TwinState, type TwinFeature } from './index';

export type Listener = 'alex' | 'mika' | 'you';

/** Fictional aggregate history. A fresh object keeps the examples separate from learning. */
export function personaTwin(listener: Exclude<Listener, 'you'>): TwinState {
  const state = createTwin();
  state.listener = personaListener(listener);
  state.wordLevel = listener === 'alex' ? 1 : 3;
  const focus: TwinFeature[] = listener === 'alex' ? ['condition'] : ['number', 'correction'];
  Object.assign(state.totals, {lines: 80, misses: 8, asks: 8});
  for (const feature of focus) {
    Object.assign(state.features[feature], {exposures: 10, misses: 6, events: 6});
  }
  return state;
}
