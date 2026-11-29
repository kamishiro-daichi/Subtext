import { expect, it } from 'vitest';
import { createTwin, predictUnknown } from '../twin';
import { personaTwin } from '../twin/personas';
import { practiceReference } from './growth';
import { chooseHelp } from './help';
import { DIMENSIONS, lineLoads } from './loads';

it('calibrates posterior-predictive help on all 48 fixed practice lines', () => {
  const prior = createTwin();
  const strong = createTwin();
  for (const dimension of DIMENSIONS) strong.listener.means[dimension] = -0.5;
  for (const key of ['m', ...DIMENSIONS] as const) strong.listener.precision[key] = 100;
  const profiles = { prior, alex: personaTwin('alex'), mika: personaTwin('mika'), strong };
  const references = practiceReference();
  expect(references).toHaveLength(48);
  const levels = (profile: typeof prior) => {
    const counts = [0, 0, 0, 0];
    for (const { text, pins, stakes, phrases } of references) {
      const slots = lineLoads(text, 'en', pins, { phrases, now: new Date('2026-11-22T12:00Z'),
        probabilityNew: (id, level) => Number(predictUnknown(profile, id, level)) });
      counts[chooseHelp(profile.listener, slots, { stakes }).level]++;
    }
    return counts;
  };
  const results = Object.fromEntries(Object.entries(profiles).map(([name, profile]) => [name, levels(profile)]));
  console.table(results);
  expect((results.prior[2] + results.prior[3]) / references.length).toBeLessThanOrEqual(0.3);
  expect(results.prior[3] / references.length).toBeLessThanOrEqual(0.1);
  expect(results.alex[2]).toBeGreaterThan(results.mika[2]);
  expect(1 - results.strong[0] / references.length).toBeLessThanOrEqual(0.1);
});
