import { expect, it } from 'vitest';
import { comfortRadii, ConversationMoments, momentAxes, outsideComfort, successValue } from './memory';

const evidence = {alone: 0.39, assisted: 0.39, helped: false, loads: momentAxes([{dimension: 'changes', load: 1}])};

it('values a hard correction more than an easy condition and discounts help', () => {
  expect(successValue(0.39, 0.39).value / successValue(0.82, 0.82).value).toBeGreaterThan(4.5);
  expect(successValue(0.39, 0.82).share).toBeCloseTo(0.18 / 0.61);
  expect(successValue(0.39, 0.82, true).value).toBeCloseTo(0.8 * -Math.log2(0.39));
});

it('counts only acknowledged questions with a full loss-free window and re-encountered unopened words', () => {
  const tracker = new ConversationMoments(1000, false);
  tracker.heard(true);
  tracker.heard(false);
  tracker.acknowledge('first', 1000, evidence);
  tracker.lost('first', 30999);
  tracker.acknowledge('second', 2000, evidence);
  tracker.acknowledge('tooRecent', 9000, evidence);
  tracker.metLearningWord('en:003', 'first', evidence);
  tracker.openedWord('en:003');
  tracker.metLearningWord('en:004', 'second', evidence);
  const memory = tracker.finish('id', 32000);
  expect(memory.moments.map(m => m.kind)).toEqual(['addressed','familiarWord']);
  expect(memory).toMatchObject({outside: 1, lines: 2});
  expect(JSON.stringify(memory)).not.toContain('en:');
});

it('orders only three successes by value and computes the reference simplex', () => {
  const tracker = new ConversationMoments(0, true);
  for (const p of [0.1, 0.9, 0.2, 0.4]) tracker.success('figure', {...evidence, alone: p, assisted: p});
  const memory = tracker.finish('id', 10);
  expect(memory.moments.map(m => m.value)).toEqual([0.1, 0.2, 0.4].map(p => -Math.log2(p)));
  const radii = comfortRadii({m:Math.log(0.2/0.8), words:0, logic:0, changes:0, figures:0, pace:0}, 0.8);
  expect(radii[0]).toBeCloseTo(1);
  expect(outsideComfort([0, 1.1, 0], radii)).toBe(true);
  expect(outsideComfort([0.2, 0.2, 0], radii)).toBe(false);
});
