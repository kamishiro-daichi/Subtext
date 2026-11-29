import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import fixture from './fixtures/model-sequence.json';
import { ListenerHistory } from '../src/model/history';
import { DIMENSIONS, type Dimension } from '../src/model/loads';
import {
  createListener, missProbability, nextBacklog, responsibilities, startConversation, updateListener,
  type ListenerContext, type ListenerObservation,
} from '../src/model/listener';
import { correctListenerStatement, listenerStatements } from '../src/model/statements';
import { createStore } from '../src/store';
import { createTwin, updateTwin } from '../src/twin';
import { personaTwin } from '../src/twin/personas';

const number: ListenerContext = { dimension: 'figures', load: 1, backlog: 0 };
const condition: ListenerContext = { dimension: 'logic', load: 1.5, backlog: 0.5 };
const day = 86_400_000;

afterEach(() => vi.useRealTimers());

it('matches the Python golden posterior and evidence to one millionth', () => {
  let posterior = createListener(fixture.setup as Dimension[]);
  const sequence = fixture.steps as (ListenerObservation | { type: 'conversation'; at: number })[];
  for (const step of sequence) {
    posterior = step.type === 'conversation' ? startConversation(posterior, step.at) : updateListener(posterior, step);
  }

  for (const parameter of ['m', ...DIMENSIONS] as const) {
    expect(posterior.means[parameter]).toBeCloseTo(fixture.reference.means[parameter], 6);
    expect(posterior.precision[parameter]).toBeCloseTo(fixture.reference.precision[parameter], 6);
  }
  for (const dimension of DIMENSIONS) {
    for (const count of ['misses', 'directMisses', 'successes', 'seen'] as const) {
      expect(posterior.evidence[dimension][count]).toBeCloseTo(fixture.reference.evidence[dimension][count], 6);
    }
  }
  expect(posterior.lastConversationAt).toBe(fixture.reference.lastConversationAt);
});

describe('posterior updates', () => {
  it('uses the exact no-press gradient and does not count a success', () => {
    const before = createListener();
    const after = updateListener(before, { type: 'silence', slots: [number] });
    const derivative = -0.6 * 0.1 * 0.9 / (1 - 0.6 * 0.1);
    const curvature = derivative * (1 - 2 * 0.1) - derivative ** 2;
    expect(after.precision.m).toBeCloseTo(1 - curvature, 12);
    expect(after.means.m).toBeCloseTo(before.means.m + derivative / after.precision.m, 12);
    expect(after.evidence.figures).toEqual({ seen: 1, misses: 0, directMisses: 0, successes: 0 });
    expect(after.means.logic).toBe(0);
    expect(before.evidence.figures.seen).toBe(0);
  });

  it('uses initial miss probabilities for responsibilities and divides 0.6 weight', () => {
    const before = createListener();
    const slots = [number, condition];
    const probabilities = slots.map((slot) => missProbability(before, slot, false));
    const weights = responsibilities(before, slots);
    expect(weights[1]).toBeGreaterThan(weights[0]);
    expect(weights[0]).toBeCloseTo(probabilities[0] / (probabilities[0] + probabilities[1]), 12);
    const after = updateListener(before, { type: 'rewind', slots });
    expect(after.evidence.figures.misses).toBeCloseTo(0.6 * weights[0], 12);
    expect(after.evidence.logic.misses).toBeCloseTo(0.6 * weights[1], 12);
    expect(after.evidence.figures.misses + after.evidence.logic.misses).toBeCloseTo(0.6, 12);
  });

  it('grows every variance once per elapsed day without changing the means or observations', () => {
    const before = startConversation(createListener(['words']), 1000);
    const after = startConversation(before, 1000 + day * 3.5);
    for (const parameter of ['m', ...DIMENSIONS] as const) {
      expect(1 / after.precision[parameter]).toBeCloseTo(1 / before.precision[parameter] + 0.07, 12);
      expect(after.means[parameter]).toBe(before.means[parameter]);
    }
    expect(startConversation(after, 1000)).toBe(after);
    expect(startConversation(after, after.lastConversationAt!)).toBe(after);
    expect(after.evidence).toEqual(before.evidence);
  });

  it('uses the documented fixed persona parameters and deduplicates setup dimensions', () => {
    const alex = personaTwin('alex');
    const mika = personaTwin('mika');
    expect(alex.listener.means).toEqual({ m: Math.log(0.25), words: 1, logic: 0.6, figures: 0, changes: 0, pace: 0 });
    expect(mika.listener.means).toEqual({ m: Math.log(0.25), words: 0, logic: 0, figures: 0.8, changes: 1, pace: 0 });
    expect(Object.values(mika.listener.precision)).toEqual([100, 100, 100, 100, 100, 100]);
    expect(alex.wordLevel).toBe(1);
    expect(mika.wordLevel).toBe(3);
    const setup = { type: 'calibrate', words: [], priorFeatures: ['number', 'deadline', 'condition'] } as const;
    const calibrated = updateTwin(createTwin(), setup);
    expect(calibrated.listener.means).toMatchObject({ figures: 0.4, logic: 0.4 });
    expect(updateTwin(calibrated, setup).listener.means).toEqual(calibrated.listener.means);
  });

  it('requires evidence and a relative contrast before assigning weakness or strength', () => {
    let posterior = createListener(['figures']);
    expect(listenerStatements(posterior)).toEqual([]);
    posterior = updateListener(posterior, { type: 'part', slot: number, missed: true });
    expect(listenerStatements(posterior)).toMatchObject([{ dimension: 'figures', kind: 'early' }]);
    for (let observation = 0; observation < 25; observation++) {
      posterior = updateListener(posterior, { type: 'diagnostic', slot: number, missed: true });
      posterior = updateListener(posterior, { type: 'diagnostic', slot: condition, missed: false });
    }
    expect(listenerStatements(posterior)).toMatchObject([
      { dimension: 'figures', kind: 'firm' }, { dimension: 'logic', kind: 'strength' },
    ]);
    const suppressed = correctListenerStatement(posterior, 'figures', 'weakness', 'suppress');
    expect(listenerStatements(suppressed).some(({ dimension }) => dimension === 'figures')).toBe(false);
    const forgotten = correctListenerStatement(posterior, 'figures', 'weakness', 'forget');
    expect(forgotten.evidence.figures).toEqual({ seen: 0, misses: 0, directMisses: 0, successes: 0 });
  });
});

describe('numeric conversation history', () => {
  it('decays backlog from the previous load and observes actual elapsed silence once', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const observe = vi.fn();
    const history = new ListenerHistory(observe);
    const first = history.heard(Date.now(), [number, condition]);
    expect(first.backlog).toBe(0);
    vi.advanceTimersByTime(6_000);
    const second = history.heard(Date.now(), [number]);
    expect(second.backlog).toBeCloseTo(1.25, 12);
    vi.advanceTimersByTime(2_000);
    const third = history.heard(Date.now(), [condition]);
    expect(third.backlog).toBeCloseTo(nextBacklog(1.25, 1, 2_000), 12);
    vi.advanceTimersByTime(7_001);
    expect(observe).toHaveBeenCalledExactlyOnceWith({ type: 'silence', slots: first.slots });
    history.dispose();
    expect(observe).toHaveBeenCalledTimes(1);
  });

  it('defers fuzzy rewind evidence and replaces it with a tapped slot', () => {
    vi.useFakeTimers();
    vi.setSystemTime(30_000);
    const observed = vi.fn();
    const history = new ListenerHistory(observed);
    const source = { ...number, text: 'Extra data does not survive the numeric history' };
    const frame = history.heard(Date.now(), [source]);
    vi.advanceTimersByTime(15_000);
    history.press(Date.now());
    expect(observed).not.toHaveBeenCalled();
    history.direct(frame, source, 'part', true);
    history.closeRewind();
    vi.advanceTimersByTime(2);
    expect(observed).toHaveBeenCalledExactlyOnceWith({ type: 'part', slot: number, missed: true });
    expect(JSON.stringify(frame)).not.toContain(source.text);
    history.dispose();
  });

  it('uses a direct clause label from an older visible row without attributing the rewind again', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const observe = vi.fn();
    const history = new ListenerHistory(observe);
    const older = history.heard(Date.now(), [], { silence: false });
    vi.advanceTimersByTime(20_000);
    history.heard(Date.now(), [number], { silence: false });
    history.press(Date.now());
    history.direct(older, { kind: 'what', dimension: 'words', load: 1 }, 'part', true, { resolvesRewind: true });
    history.closeRewind();
    expect(observe).toHaveBeenCalledExactlyOnceWith({
      type: 'part', slot: { dimension: 'words', load: 1, backlog: 0 }, missed: true,
    });
    history.dispose();
  });

  it('collects only the last 15 seconds, then flushes one unresolved rewind on exit', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const observe = vi.fn();
    const history = new ListenerHistory(observe);
    const first = history.heard(Date.now(), [number]);
    vi.advanceTimersByTime(4000);
    const second = history.heard(Date.now(), [condition]);
    vi.advanceTimersByTime(11_001);
    history.press(Date.now());
    history.dispose();
    history.closeRewind();
    expect(observe.mock.calls.map(([observation]) => observation)).toEqual([
      { type: 'silence', slots: first.slots },
      { type: 'rewind', slots: second.slots },
    ]);
  });
});

it('migrates a saved v4 twin once, keeps word states, and clears the posterior on deletion', async () => {
  const factory = new IDBFactory();
  const { listener: _, ...old } = createTwin();
  old.wordLevel = 2;
  old.words['en:001'] = { state: 'learning', source: 'user', seenSessions: [42] };
  old.features.number.feedback = 'confirmed';
  old.features.deadline.feedback = 'confirmed';
  old.features.correction.prior = true;

  await new Promise<void>((resolve, reject) => {
    const open = factory.open('subtext', 2);
    open.onupgradeneeded = () => open.result.createObjectStore('twin').put(old, 'profile');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { open.result.close(); resolve(); };
  });
  const store = createStore(() => factory);
  const state = await store.getTwin();
  expect(state.words).toEqual(old.words);
  expect(state.wordLevel).toBe(2);
  expect(state.listener.means).toMatchObject({ figures: 0.4, changes: 0 });
  const input = { ...number, text: 'Private sentence about another person' };
  const updated = await store.updateTwin({
    type: 'listener-observation', observation: { type: 'repair', slot: input, missed: true },
  });
  expect(JSON.stringify(await store.getTwin())).not.toContain(input.text);
  expect(updated.listener.evidence.figures.misses).toBe(0.8);
  expect((await store.deleteTwin()).listener).toEqual(createListener());
  expect((await store.getTwin()).listener).toEqual(createListener());
});
