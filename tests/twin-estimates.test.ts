import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_LISTENER, playDemo, DEMO_DURATION_MS } from '../src/demo';
import { dictionary, lookupTerm, type WordLevel } from '../src/dict';
import { extractPins } from '../src/rules';
import {
  baseRate, createTwin, featureEstimate, flagLine, predictUnknown, recentTwinLines, twinLine,
  twinSelfCheck, twinStatements, updateTwin, wordLevelFromAnswers,
  type TwinAskLine, type TwinFeature, type TwinFlag, type TwinLine, type TwinState,
} from '../src/twin';

const baseline = lookupTerm('baseline', 'en')!.id;
const numberLine: TwinAskLine = { at: 0, termIds: [], features: ['number'], flagged: true, firstAsk: true };
const neutral: TwinLine = { at: 0, termIds: [], features: [] };
const vocabulary: TwinLine = { at: 0, termIds: [baseline], features: ['unknown_word'] };

function withExposures(twin: TwinState, amount: number, line: TwinLine = neutral): TwinState {
  for (let exposure = 0; exposure < amount; exposure++) {
    twin = updateTwin(twin, { type: 'heard', line, sessionStartedAt: 0 });
  }
  return twin;
}

describe('listening estimates', () => {
  it('uses the baseline floor and applies the four-exposure prior exactly', () => {
    const untrained = createTwin();
    expect(baseRate(untrained)).toBe(0.1);
    const told = updateTwin(untrained, { type: 'calibrate', words: [], priorFeatures: ['number'] });
    expect(featureEstimate(told, 'number')).toMatchObject({ prior: 0.2, rate: 0.2, lift: 2, likely: true });
    let trained = withExposures(withExposures(told, 10), 1, numberLine);
    expect(baseRate(trained)).toBe(0.05);
    trained = updateTwin(trained, { type: 'opened', line: numberLine });
    const estimate = featureEstimate(trained, 'number');
    expect(estimate.base).toBeCloseTo(1 / 11);
    expect(estimate.prior).toBeCloseTo(2 / 11);
    expect(estimate.rate).toBeCloseTo((1 + 4 * (2 / 11)) / 5);
    expect(estimate.lift).toBeCloseTo(3.8);
  });

  it('describes two early actions and requires stronger evidence before flagging', () => {
    let twin = withExposures(withExposures(createTwin(), 20), 1, numberLine);
    twin = updateTwin(twin, { type: 'opened', line: numberLine });
    twin = updateTwin(twin, { type: 'opened', line: { ...numberLine, firstAsk: false } });
    expect(twinStatements(twin)).toMatchObject([{ feature: 'number', source: 'learned', early: true, events: 2, misses: 2 }]);
    expect(flagLine(twin, numberLine)).toEqual({ flagged: false, reasons: [] });
    twin = updateTwin(twin, { type: 'opened', line: { ...numberLine, firstAsk: false } });
    expect(flagLine(twin, numberLine)).toEqual({ flagged: true, reasons: [{ kind: 'feature', feature: 'number' }] });
    const suppressed = updateTwin(twin, { type: 'statement', feature: 'number', action: 'suppress' });
    expect(flagLine(suppressed, numberLine).flagged).toBe(false);
    expect(twinStatements(suppressed)).toEqual([]);
    const confirmed = updateTwin(twin, { type: 'statement', feature: 'number', action: 'confirm' });
    const quiet = withExposures(confirmed, 100, numberLine);
    expect(flagLine(quiet, numberLine).flagged).toBe(false);
    expect(twinStatements(quiet)).toMatchObject([{ feature: 'number', feedback: 'confirmed' }]);
  });

  it('calibrates word level and uses state or dictionary level to identify unknown terms', () => {
    const exampleLevel = dictionary('en')[0].level ?? 2;
    const [first, second, third] = dictionary('en').filter((entry) => (entry.level ?? exampleLevel) === exampleLevel);
    expect(wordLevelFromAnswers([])).toBeNull();
    expect(wordLevelFromAnswers([
      { id: first.id, level: exampleLevel, known: true }, { id: first.id, level: exampleLevel, known: true },
    ])).toBe(0);
    expect(wordLevelFromAnswers([
      { id: first.id, level: exampleLevel, known: true },
      { id: second.id, level: exampleLevel, known: true },
      { id: third.id, level: exampleLevel, known: false },
    ])).toBe(exampleLevel);

    const twin = { ...createTwin(), wordLevel: 1 as const };
    const levelForTerm = (): WordLevel => 2;
    expect(predictUnknown(twin, baseline)).toBe((lookupTerm('baseline', 'en')?.level ?? 0) > 1);
    expect(predictUnknown(twin, baseline, 1)).toBe(false);
    expect(flagLine(twin, vocabulary, levelForTerm)).toEqual({ flagged: true, reasons: [{ kind: 'word', termId: baseline }] });
    const known = updateTwin(twin, { type: 'word-correction', termId: baseline, state: 'known' });
    expect(flagLine(known, vocabulary, levelForTerm).flagged).toBe(false);
    const off = updateTwin(twin, { type: 'settings', enabled: false });
    expect(flagLine(off, vocabulary, levelForTerm).flagged).toBe(false);
  });

  it('reports unique flagged and asked lines only after ten ask actions', () => {
    const word = { ...numberLine, flagged: false };
    let twin = updateTwin(createTwin(), { type: 'heard', line: numberLine, sessionStartedAt: 0, flagged: true });
    twin = updateTwin(twin, { type: 'heard', line: word, sessionStartedAt: 0 });
    twin = updateTwin(twin, { type: 'opened', line: numberLine });
    twin = updateTwin(twin, { type: 'opened', line: word });
    for (let ask = 2; ask < 9; ask++) twin = updateTwin(twin, { type: 'opened', line: { ...word, firstAsk: false } });
    expect(twinSelfCheck(twin)).toBeUndefined();
    twin = updateTwin(twin, { type: 'opened', line: { ...word, firstAsk: false } });
    expect(twinSelfCheck(twin)).toEqual({ asks: 10, flaggedLines: 1, askedLines: 2, flaggedAsked: 1 });
  });
});

afterEach(() => vi.useRealTimers());

function replay(priors: TwinFeature[], wordLevel: WordLevel, presses: readonly number[]) {
  const anchor = new Date(2026, 10, 21, 12).getTime();
  vi.useFakeTimers();
  vi.setSystemTime(anchor);
  let twin: TwinState = { ...updateTwin(createTwin(), { type: 'calibrate', words: [], priorFeatures: priors }), wordLevel };
  const vendor = lookupTerm('vendor', 'en')!.id;
  const level = (id: string): WordLevel => id === vendor ? 2 : 1;
  const heard: (TwinLine & { flagged: boolean; asked: boolean })[] = [];
  const flags: TwinFlag[] = [];
  playDemo('en', (text, index) => {
    const at = Date.now();
    const pins = extractPins(text, 'en', { ownName: DEMO_LISTENER.en, now: new Date(at) });
    const line = twinLine(text, 'en', pins, at, (id) => predictUnknown(twin, id, level(id)));
    const flag = flagLine(twin, line, level);
    flags.push(flag);
    const frame = { ...line, flagged: flag.flagged, asked: false };
    heard.push(frame);
    twin = updateTwin(twin, { type: 'heard', line, sessionStartedAt: anchor, flagged: flag.flagged });
    if (presses.includes(index)) {
      const lines = recentTwinLines(heard, at).map((entry) => {
        const firstAsk = !entry.asked;
        entry.asked = true;
        return { ...entry, firstAsk };
      });
      twin = updateTwin(twin, { type: 'rewind', at, lines });
    }
  });
  vi.advanceTimersByTime(DEMO_DURATION_MS);
  vi.useRealTimers();
  return { flags, vendor, statements: twinStatements(twin), totals: twin.totals };
}

it('replays one English demo with scripted Alex and Mika asks', () => {
  const alex = replay(['condition'], 1, [3, 6, 12]);
  const mika = replay(['number', 'correction'], 3, [4, 9, 10]);
  expect(alex.flags).toHaveLength(15);
  expect(mika.flags).toHaveLength(15);
  expect(alex.flags[0].reasons).toContainEqual({ kind: 'word', termId: alex.vendor });
  expect(mika.flags[0].flagged).toBe(false);
  expect(alex.flags[3].reasons).toContainEqual({ kind: 'feature', feature: 'condition' });
  expect(mika.flags[4].reasons).toContainEqual({ kind: 'feature', feature: 'number' });
  expect(mika.flags[2].reasons).toContainEqual({ kind: 'feature', feature: 'correction' });
  expect(alex.statements).toContainEqual(expect.objectContaining({ feature: 'condition', source: 'learned', events: 3, early: true }));
  expect(mika.statements).toContainEqual(expect.objectContaining({ feature: 'number', source: 'learned', events: 3, early: true }));
  expect(mika.statements).toContainEqual(expect.objectContaining({ feature: 'correction', source: 'learned', events: 2, early: true }));
  expect(alex.totals).toMatchObject({ lines: 15, asks: 3 });
  expect(mika.totals).toMatchObject({ lines: 15, asks: 3 });
});
