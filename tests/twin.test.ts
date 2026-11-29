import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { dictionary, lookupTerm, lookupTermById } from '../src/dict';
import { extractPins } from '../src/rules';
import { createStore } from '../src/store';
import { createTwin, recentTwinLines, twinLine, updateTwin, type TwinAskLine, type TwinLine } from '../src/twin';

const baseline = lookupTerm('baseline', 'en')!.id;
const numberLine: TwinAskLine = { at: 1_000, features: ['number'], termIds: [baseline], flagged: true, firstAsk: true };
const conditionLine: TwinAskLine = { at: 16_000, features: ['condition'], termIds: [], flagged: false, firstAsk: true };

describe('local listening signals', () => {
  it('returns opaque dictionary IDs and keeps only eligible rule features and length', () => {
    expect(dictionary('en').every(({ id }) => /^en:\d{3}$/u.test(id))).toBe(true);
    expect(dictionary('ja').every(({ id }) => /^ja:\d{3}$/u.test(id))).toBe(true);
    const entries = [...dictionary('en'), ...dictionary('ja')];
    expect(new Set(entries.map(({ id }) => id)).size).toBe(entries.length);
    expect(lookupTermById(baseline)?.entry.term).toBe('Baseline');
    const text = 'Mika, could you send the baseline in eight copies by tomorrow only if Legal approves the notes we reviewed with Vale today?';
    const pins = extractPins(text, 'en', { ownName: 'Mika', now: new Date(2026, 10, 21, 12) });
    expect(twinLine(text, 'en', pins, 7, (id) => id === baseline)).toEqual({
      at: 7, termIds: [baseline],
      features: ['number', 'name', 'deadline', 'condition', 'unknown_word', 'long_sentence', 'question_to_me'],
    });
    expect(twinLine('あ'.repeat(39), 'ja', [], 0).features).toEqual([]);
    expect(twinLine('あ'.repeat(40), 'ja', [], 0).features).toEqual(['long_sentence']);
    const correction = "Actually, make that twelve.";
    expect(twinLine(correction, 'en', extractPins(correction, 'en'), 9).features).toEqual(['number', 'correction']);
  });

  it('divides one ask across the last fifteen seconds and credits a row once per opening', () => {
    const lines = [{ ...numberLine, at: 999 }, numberLine, conditionLine, { ...conditionLine, at: 16_001 }];
    const recent = recentTwinLines(lines, 16_000);
    expect(recent).toEqual([numberLine, conditionLine]);
    expect(recent[0]).toBe(numberLine);

    const initial = createTwin();
    const heardNumber = updateTwin(initial, { type: 'heard', line: numberLine, sessionStartedAt: 0, flagged: true });
    const heard = updateTwin(heardNumber, { type: 'heard', line: conditionLine, sessionStartedAt: 0 });
    const first = updateTwin(heard, { type: 'rewind', at: 16_000, lines });
    const second = updateTwin(first, { type: 'opened', line: { ...numberLine, firstAsk: false } });
    expect(initial.totals.lines).toBe(0);
    expect(first.features.number).toMatchObject({ exposures: 1, misses: 0.5, events: 1 });
    expect(first.features.condition).toMatchObject({ exposures: 1, misses: 0.5, events: 1 });
    expect(second.features.number).toMatchObject({ exposures: 1, misses: 1.5, events: 2 });
    expect(second.totals).toEqual({ lines: 2, misses: 2, asks: 2, flaggedLines: 1, askedLines: 2, flaggedAsked: 1 });
    expect(updateTwin(second, { type: 'rewind', at: 40_000, lines })).toBe(second);
  });

  it('learns saved words from completed actions and counts distinct meetings before a known guess', () => {
    let twin = createTwin();
    for (const sessionStartedAt of [0, 20, 0]) {
      twin = updateTwin(twin, { type: 'heard', line: numberLine, sessionStartedAt });
    }
    expect(twin.words[baseline]).toEqual({ seenSessions: [0, 20] });
    twin = updateTwin(twin, { type: 'heard', line: numberLine, sessionStartedAt: 40 });
    expect(twin.words[baseline]).toEqual({ state: 'known', source: 'probably_known', seenSessions: [0, 20, 40] });
    twin = updateTwin(twin, { type: 'hint', termId: baseline, stage: 'opened' });
    expect(twin.words[baseline]).toMatchObject({ state: 'unknown', source: 'hint' });
    twin = updateTwin(twin, { type: 'hint', termId: baseline, stage: 'meaning' });
    expect(twin.words[baseline]).toMatchObject({ state: 'learning', source: 'hint' });
    twin = updateTwin(twin, { type: 'word-book', termId: baseline });
    expect(twin.words[baseline]).toMatchObject({ state: 'learning', source: 'word_book' });
    twin = updateTwin(twin, { type: 'word-correction', termId: baseline, state: 'known' });
    twin = updateTwin(twin, { type: 'hint', termId: baseline, stage: 'second' });
    expect(twin.words[baseline]).toMatchObject({ state: 'known', source: 'user' });
    expect(updateTwin(twin, { type: 'hint', termId: 'unlisted term', stage: 'opened' }).words).toEqual(twin.words);
  });

  it('handles calibration, feedback, removal and practice without counting captions or removal as misses', () => {
    const level = dictionary('en')[0].level ?? 2;
    const [first, second] = dictionary('en').filter((entry) => (entry.level ?? level) === level);
    const setup = updateTwin(createTwin(), {
      type: 'calibrate', priorFeatures: ['condition'],
      words: [first, second].map(({ id }) => ({ id, level, known: true })),
    });
    expect(setup.wordLevel).toBe(level);
    expect(setup.words[first.id]).toMatchObject({ state: 'known', source: 'word_check' });
    expect(setup.features.condition.prior).toBe(true);
    const removed = updateTwin(setup, { type: 'remove', kind: 'number' });
    expect(removed.totals.misses).toBe(0);
    expect(removed.removed.number).toBe(1);
    expect(updateTwin(removed, { type: 'restore', kind: 'number' }).removed).toEqual({});
    const practice = { type: 'practice-result', sessionStartedAt: 0, line: numberLine, outcome: 'missed' } as const;
    expect(updateTwin(setup, { ...practice, captions: true })).toBe(setup);
    const missed = updateTwin(setup, practice);
    expect(missed.totals).toMatchObject({ lines: 1, misses: 1, asks: 0, askedLines: 0 });
    expect(missed.features.number).toMatchObject({ exposures: 1, misses: 1, events: 1 });
    expect(missed.words[baseline]).toMatchObject({ state: 'unknown', source: 'practice' });

    const caught = updateTwin(missed, { ...practice, outcome: 'caught', exposed: true });
    expect(caught.totals).toEqual(missed.totals);
    const locked = updateTwin(caught, { type: 'statement', feature: 'number', action: 'confirm' });
    expect(locked.features.number.feedback).toBe('confirmed');
    const forgotten = updateTwin(locked, { type: 'statement', feature: 'number', action: 'forget' });
    expect(forgotten.features.number).toEqual(createTwin().features.number);
    expect(forgotten.totals).toEqual(locked.totals);

    const paused = updateTwin(forgotten, { type: 'settings', paused: true });
    expect(updateTwin(paused, practice)).toBe(paused);
    const off = updateTwin(paused, { type: 'settings', enabled: false, paused: false });
    expect(updateTwin(off, practice)).toBe(off);
    expect(updateTwin(off, { type: 'word-correction', termId: baseline, state: 'known' }).words[baseline]?.state).toBe('known');
  });
});

function createV1(factory: IDBFactory): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = factory.open('subtext', 1);
    open.onerror = () => reject(open.error);
    open.onupgradeneeded = () => {
      const db = open.result;
      db.createObjectStore('settings').put({ initialized: true, ownName: 'Sam' }, 'preferences');
      db.createObjectStore('records', { keyPath: 'id' });
      db.createObjectStore('words', { keyPath: ['language', 'term'] }).put({ language: 'en', term: 'Baseline' });
    };
    open.onsuccess = () => {
      open.result.close();
      resolve();
    };
  });
}

describe('twin IndexedDB store', () => {
  it('upgrades version one and orders migrations, updates and deletions without replacing saved data', async () => {
    const factory = new IDBFactory();
    await createV1(factory);
    const store = createStore(() => factory);
    expect(await store.getSettings()).toMatchObject({ initialized: true, ownName: 'Sam' });
    expect(await store.listWords()).toEqual([{ language: 'en', term: 'Baseline' }]);
    expect(await store.getTwin()).toEqual(createTwin());

    const first = store.updateTwin({ type: 'heard', line: numberLine, sessionStartedAt: 0 });
    const clear = store.deleteTwin();
    const last = store.updateTwin({ type: 'heard', line: conditionLine, sessionStartedAt: 20 });
    const snapshots = await Promise.all([first, clear, last]);
    expect(snapshots[0].features.number.exposures).toBe(1);
    expect(snapshots[1]).toEqual(createTwin());
    const persisted = await createStore(() => factory).getTwin();
    expect(persisted).toEqual(snapshots[2]);
    expect(persisted.totals.lines).toBe(1);
    expect(persisted.features.number.exposures).toBe(0);
    expect(persisted.features.condition.exposures).toBe(1);
    await store.updateTwin({ type: 'settings', enabled: false, paused: true });
    expect(await store.deleteTwin()).toEqual({ ...createTwin(), enabled: false, paused: true });
    expect(await store.getTwin()).toMatchObject({ enabled: false, paused: true, totals: createTwin().totals });
    await store.deleteEverything();
    expect(await store.getTwin()).toEqual(createTwin());
    expect(await store.listWords()).toEqual([]);
  });

  it('keeps no original sentence or word of length four or more from a simulated meeting', async () => {
    const factory = new IDBFactory();
    const store = createStore(() => factory);
    const spoken = [
      'Rin, could you route the baseline by Tuesday?',
      'Hawthorn measured seven packets yesterday.',
      'Unless sunset arrives, open the amber gate.',
    ];
    const context = { now: new Date(2026, 10, 21, 12), registeredNames: ['Rin'] };
    const frames: TwinLine[] = [];
    for (const [index, text] of spoken.entries()) {
      const line = twinLine(text, 'en', extractPins(text, 'en', context), 10 + index);
      frames.push(line);
      const withUnexpectedData = { ...line, text, termIds: [...line.termIds, 'Hawthorn'] };
      await store.updateTwin({ type: 'heard', line: withUnexpectedData, sessionStartedAt: 1 });
    }
    await store.updateTwin({ type: 'rewind', at: 14, lines: frames.map((line) => ({ ...line, flagged: false, firstAsk: true })) });
    const twin = await store.getTwin();
    expect(twin.totals).toMatchObject({ lines: 3, misses: 1 });
    expect(twin.words[baseline]?.seenSessions).toEqual([1]);
    const snapshot = JSON.stringify(twin).toLowerCase();
    for (const text of spoken) {
      expect(snapshot).not.toContain(text.toLowerCase());
      for (const word of text.toLowerCase().match(/\p{L}{4,}/gu) ?? []) expect(snapshot).not.toContain(word);
    }
  });
});
