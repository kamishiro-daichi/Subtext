import { IDBFactory } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { ListenerHistory } from '../src/model/history';
import { createStore } from '../src/store';
import { createTwin } from '../src/twin';

afterEach(() => vi.useRealTimers());

it.each([2, 3])('hydrates the absent growth history in a version %d twin', async (version) => {
  const factory = new IDBFactory();
  const { listener, memories: _memories, snapshots: _snapshots, ...v4 } = createTwin();
  v4.features.number.feedback = 'confirmed';
  v4.words['en:001'] = { state: 'known', source: 'user', seenSessions: [] };
  const stored = {
    ...v4,
    ...(version === 3 ? { listener: { ...listener, means: { ...listener.means, figures: 0.67 } } } : {}),
  };
  await new Promise<void>((resolve, reject) => {
    const request = factory.open('subtext', version);
    request.onupgradeneeded = () => request.result.createObjectStore('twin').put(stored, 'profile');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => { request.result.close(); resolve(); };
  });
  const store = createStore(() => factory);
  const migrated = await store.getTwin();
  expect(migrated.words).toEqual(v4.words);
  expect(migrated.listener.means.figures).toBe(version === 3 ? 0.67 : 0.4);
  expect(migrated.memories).toEqual([]);
  expect(migrated.snapshots).toEqual([]);

  await store.updateTwin({ type: 'listener-observation', observation: {
    type: 'part', missed: true, slot: { dimension: 'logic', load: 1, backlog: 0 },
  } });
  const outcome = await store.deleteTwin();
  expect(outcome).toEqual(createTwin());
  expect(await store.getTwin()).toEqual(createTwin());
});

it('drops in-flight observations without replaying them after deletion', () => {
  vi.useFakeTimers();
  vi.setSystemTime(1000);
  const sink = vi.fn();
  const history = new ListenerHistory(sink);
  const slot = { dimension: 'figures', load: 1 } as const;
  history.heard(Date.now(), [slot]);
  history.press(Date.now());
  history.heard(Date.now(), [slot]);
  history.discardObservations();
  history.closeRewind();
  vi.advanceTimersByTime(16_000);
  expect(sink).not.toHaveBeenCalled();
  const heardAfter = history.heard(Date.now(), [slot]);
  expect(heardAfter.backlog).toBe(0);
  vi.advanceTimersByTime(16_000);
  expect(sink).toHaveBeenCalledExactlyOnceWith({ type: 'silence', slots: heardAfter.slots });
  history.dispose();
});

it('clears saved moments and daily snapshots in the same deletion as the posterior', async () => {
  const factory = new IDBFactory();
  const state = createTwin();
  state.snapshots.push({ at: 12, means: { ...state.listener.means } });
  state.memories.push({ id: 'meeting-1', startedAt: 12, durationMs: 1_000, practice: false, lines: 1, outside: 0,
    note: 'I followed the changes.', moments: [{ kind: 'correctedFigure', mode: 'alone', value: 1, loads: [0, 1, 1] }] });
  await new Promise<void>((resolve, reject) => {
    const request = factory.open('subtext', 3);
    request.onupgradeneeded = () => request.result.createObjectStore('twin').put(state, 'profile');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => { request.result.close(); resolve(); };
  });
  const store = createStore(() => factory);
  expect((await store.getTwin()).memories).toEqual(state.memories);
  expect((await store.getTwin()).snapshots).toEqual(state.snapshots);
  await store.deleteTwin();
  expect(await store.getTwin()).toEqual(createTwin());
});
