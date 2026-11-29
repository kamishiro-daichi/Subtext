import { expect, it } from 'vitest';
import everyday from '../../data/practice/everyday.en.json';
import work from '../../data/practice/en.json';
import { createTwin, updateTwin } from '../twin';
import { describeZone, fadingHelp, zoneSamples } from './growth';
import { createListener } from './listener';
import { referenceSnapshot, takeSnapshot } from './snapshots';

const day = 86_400_000;
const initial = createListener();
const reference = (offset: number) => ({ at: offset * day, means: { ...initial.means } });

it('stores isolated numeric means once per calendar day and uses the closest four-week comparison', () => {
  const original = { ...initial.means, unexpected: 'Never stored' };
  const snapshots = takeSnapshot([], original, day);
  original.m = 42;
  expect(snapshots[0].means.m).toBe(initial.means.m);
  expect(snapshots[0].means).not.toHaveProperty('unexpected');
  expect(takeSnapshot(snapshots, original, day + 400)).toEqual(snapshots);
  expect(takeSnapshot(snapshots, original, 2 * day)).toHaveLength(2);
  expect(referenceSnapshot([reference(0), reference(3), reference(6), reference(10)], 34 * day)?.at).toBe(6 * day);
  expect(referenceSnapshot([reference(5), reference(7)], 10 * day)).toBeUndefined();
  expect(referenceSnapshot([reference(5)], 12 * day)?.at).toBe(5 * day);
  expect(referenceSnapshot([reference(5), reference(7)], 13 * day)?.at).toBe(5 * day);
  expect(referenceSnapshot([reference(5)], 5 * day)).toBeUndefined();
});

it('compares the same fixed lines of both scenarios, including alternate final rounds', () => {
  const total = [everyday, work].flatMap((script) => [...script.rounds, ...script.round3.variants])
    .reduce((n, round) => n + round.lines.length, 0);
  const today = { ...initial, means: { ...initial.means, m: -4 } };
  const older = { ...reference(0), means: { ...initial.means, m: -1.1 } };
  const figures = fadingHelp(today, older, 0.8, () => 0.5);
  expect(figures.total).toBe(total);
  expect(figures.now).toBeLessThan(figures.before!);
  const sharper = { ...today, precision: { ...today.precision, m: 1000, words: 100, figures: 100 } };
  expect(fadingHelp(sharper, older, 0.8, () => 0.5)).toEqual(figures);
  expect(fadingHelp(today, undefined, 0.8, () => 0.5).before).toBeUndefined();
});

it('draws eight repeatable posterior outlines and names the axis with the thinnest evidence', () => {
  const samples = zoneSamples(initial, 0.8);
  expect(samples).toHaveLength(8);
  expect(samples).toEqual(zoneSamples(initial, 0.8));
  expect(new Set(samples.map((sample) => JSON.stringify(sample))).size).toBeGreaterThan(1);
  expect(samples.flat().every((radius) => radius >= 0.1)).toBe(true);
  expect(describeZone(initial, [1, 2, 1], [1, 1, 1]).improvement).toBeUndefined();
  expect(describeZone(initial, [1, 3, 1], [1, 1, 1])).toEqual({
    weakestEvidence: 'words', improvement: 'logic', thin: true,
  });
});

it('records the daily snapshot when a conversation starts and respects Pause learning', () => {
  const first = updateTwin(createTwin(), { type: 'listener-conversation', at: day });
  expect(first.snapshots).toHaveLength(1);
  const during = updateTwin(first, { type: 'listener-snapshot', at: day + 50 });
  expect(during).toBe(first);
  const paused = updateTwin(first, { type: 'settings', paused: true });
  expect(updateTwin(paused, { type: 'listener-snapshot', at: 2 * day })).toBe(paused);
  expect(updateTwin(first, { type: 'listener-snapshot', at: 2 * day }).snapshots).toHaveLength(2);
});
