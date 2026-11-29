// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb';
import { expect, it } from 'vitest';
import { lookupTerm } from '../src/dict';
import { messages } from '../src/i18n';
import { twinLedger } from '../src/i18n/twin-ledger';
import { createStore, defaultSettings, withoutRecordListening, type MeetingRecord } from '../src/store';
import { chooseHelp } from '../src/model/help';
import type { TwinLine } from '../src/twin';
import { personaTwin } from '../src/twin/personas';
import { recordAdvice } from '../src/twin/record';
import { ListeningHistory } from '../src/twin/session';
import { recordText, recordsView } from '../src/ui/records';

const at = new Date(2026, 10, 21, 12).getTime();
const words = ['Baseline', 'Backlog', 'Latency'];
const [known, learning, unknown] = words.map((term) => lookupTerm(term, 'en')!.id);
const reasons = [{ kind: 'slot', slot: 'time' }] as const;

function fixture(): MeetingRecord {
  return {
    id: 'fictional-workshop', startedAt: at, endedAt: at + 60_000,
    language: 'en', mode: 'demo', title: 'Workshop', words,
    checkedPinIds: ['neutral'],
    transcript: [{ at, text: 'Fictional workshop introduction.', speaker: 'remote' }],
    pins: [
      { id: 'asked', at, confidence: 0.95, kind: 'condition', evidence: 'If the draft is ready', condition: 'If the draft is ready' },
      { id: 'unasked', at: at + 1_000, confidence: 0.95, kind: 'condition',
        evidence: 'If the invoice arrives', condition: 'If the invoice arrives' },
      { id: 'neutral', at: at + 2_000, confidence: 0.95, kind: 'question_to_me',
        evidence: 'Mika, do you have the original?', who: 'Mika' },
    ],
  };
}

function snapshot(): MeetingRecord {
  const record = fixture();
  const alex = personaTwin('alex');
  alex.words = {
    [known]: { state: 'known', seenSessions: [] },
    [learning]: { state: 'learning', seenSessions: [] },
    [unknown]: { state: 'unknown', seenSessions: [] },
  };
  const clock = chooseHelp(alex.listener, [{
    id: 'time:0', kind: 'time', dimension: 'figures', load: 2, text: 'Private evidence belongs only to the conversation',
  }], { stakes: 1 });
  const decision = (id: string) => id === 'neutral' ? undefined : clock;
  expect(clock.level).toBeGreaterThan(0);
  const histories = [new ListeningHistory(), new ListeningHistory()] as const;
  for (const pin of record.pins) {
    const line: TwinLine = {
      at: pin.at, features: pin.kind === 'condition' ? ['condition'] : ['question_to_me'], termIds: [],
    };
    for (const history of histories) history.hear(line, [pin.id], Boolean(decision(pin.id)), false);
  }
  const [opened, unopened] = histories;
  expect(opened.open('asked', (_line, flagged) => flagged)?.flagged).toBe(true);
  expect(recordAdvice(alex, unopened, record.pins, words, 'en', decision)?.missed.map(({ id }) => id)).toEqual(['asked', 'unasked']);
  return { ...record, listening: recordAdvice(alex, opened, record.pins, words, 'en', decision) };
}

it('saves only unasked flagged rows in the missed group and omits known words from the words-to-learn group', () => {
  const record = snapshot();
  expect(record.listening).toEqual({
    missed: [{ id: 'unasked', reasons }], words: [learning, unknown],
  });
  const view = recordsView(messages.en, 'en', [record], record.id, {
    select() {}, delete() {}, copy() {}, term() {}, async update() { return undefined; },
  });
  function group(title: string): string[] {
    const heading = [...view.querySelectorAll('dt')].find((item) => item.textContent === title);
    return [...heading!.nextElementSibling!.querySelectorAll('li')].map((row) => row.textContent ?? '');
  }
  expect(group(twinLedger.en.recordMissed)).toEqual([expect.stringContaining('If the invoice arrivestime')]);
  expect(JSON.stringify(record.listening)).not.toContain('Private evidence');
  expect(group(twinLedger.en.words)).toEqual(['Backlog', 'Latency']);
  expect(group(messages.en.newWords)).toEqual(words);

  const text = recordText(record, messages.en, 'en');
  const [, advice] = text.split(twinLedger.en.recordMissed + '\n');
  const [missed, toLearn] = advice.trim().split('\n\n' + twinLedger.en.words + '\n');
  expect(missed.split('\n')).toEqual([expect.stringContaining('If the invoice arrives')]);
  expect(toLearn.split('\n')).toEqual(['• Backlog', '• Latency']);
  expect(text).toContain('• Baseline');
});

it('forgets listening data in the profile and saved records while retaining record content', async () => {
  const factory = new IDBFactory();
  const store = createStore(() => factory);
  const record = snapshot();
  const count = { shown: 3, confirmed: 2, phrase: 'Private evidence' };
  record.repairCounts = { offer: count };
  const regular = { ...fixture(), id: 'regular-workshop', startedAt: at - 1_000 };
  await store.setSettings({ ...defaultSettings(), keepTranscript: true });
  await store.saveRecord(record);
  await store.saveRecord(regular);
  expect((await store.listRecords())[0].repairCounts).toEqual({ offer: { shown: 3, confirmed: 2 } });
  await store.updateTwin({ type: 'heard', line: { at, features: ['condition'], termIds: [unknown] }, sessionStartedAt: at });
  await store.updateTwin({ type: 'settings', paused: true });
  expect((await store.getTwin()).totals.lines).toBe(1);

  const forgotten = await store.deleteTwin();
  const reopened = createStore(() => factory);
  expect(forgotten.totals.lines).toBe(0);
  expect(forgotten.words).toEqual({});
  expect(forgotten.paused).toBe(true);
  expect(await reopened.getTwin()).toEqual(forgotten);
  const records = await reopened.listRecords();
  expect(records).toEqual([withoutRecordListening(record), regular]);
  expect(records[0]).not.toHaveProperty('listening');
  expect(records[0]).not.toHaveProperty('repairCounts');
  expect(records[0]).toMatchObject({ title: record.title, pins: record.pins,
    checkedPinIds: record.checkedPinIds, transcript: record.transcript, words });
  expect(record).toHaveProperty('listening');
  expect(recordText(records[0], messages.en, 'en')).not.toContain(twinLedger.en.recordMissed);
});


it('continues rendering prior saved reason formats', () => {
  const record = { ...fixture(), listening: { missed: [{ id: 'unasked',
    reasons: [{ kind: 'feature', feature: 'condition' } as const, { kind: 'word', termId: unknown } as const] }], words: [] } };
  expect(recordText(record, messages.en, 'en')).toContain('(condition, New word: Latency)');
});
