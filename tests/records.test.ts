// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { messages } from '../src/i18n';
import { createStore, defaultSettings, type MeetingRecord } from '../src/store';
import { recordText, recordsView } from '../src/ui/records';

const start = new Date(2026, 10, 21, 12).getTime();
const copy = messages.en;
const originalQuestion = 'Mika, can you check the backlog by tomorrow?';

function conversation(): MeetingRecord {
  return {
    id: 'fictional-record', startedAt: start, endedAt: start + 60_000,
    mode: 'meeting', language: 'en', words: ['backlog', 'baseline'],
    pins: [
      {
        id: 'question-one', at: start, kind: 'question_to_me', confidence: 0.95,
        evidence: originalQuestion, who: 'Mika', what: 'Check the backlog',
        due: '2026-11-22', dueText: 'tomorrow', inferenceSource: 'on_device',
      },
      {
        id: 'question-two', at: start + 10_000, kind: 'question_to_me', confidence: 0.95,
        evidence: 'Mika, do you have the first draft?', who: 'Mika',
      },
    ],
  };
}

afterEach(() => { document.body.replaceChildren(); });

it('updates record metadata atomically and preserves an opted-in historical transcript', async () => {
  const factory = new IDBFactory();
  const store = createStore(() => factory);
  const record = {
    ...conversation(), transcript: [{ at: start, text: 'Fictional original transcript.', speaker: 'remote' as const }],
  };
  await store.setSettings({ ...defaultSettings(), keepTranscript: true });
  await store.saveRecord(record);
  await store.setSettings(defaultSettings());

  await Promise.all([
    store.updateRecord(record.id, { title: '  Workshop planning  ' }),
    store.updateRecord(record.id, { pinId: 'question-one', checked: true }),
    store.updateRecord(record.id, { pinId: 'question-two', checked: true }),
  ]);
  const reopened = createStore(() => factory);
  const [saved] = await reopened.listRecords();
  expect(saved.title).toBe('Workshop planning');
  expect(saved.checkedPinIds).toEqual(['question-one', 'question-two']);
  expect(saved.transcript).toEqual(record.transcript);
  expect(saved.pins).toEqual(record.pins);

  expect(await reopened.updateRecord(record.id, { title: '' })).not.toHaveProperty('title');
  await reopened.deleteRecord(record.id);
  expect(await reopened.updateRecord(record.id, { title: 'Finished after deletion' })).toBeUndefined();
  expect(await reopened.listRecords()).toEqual([]);
});

it('saves the checklist and edits the title while keeping one original-words control', async () => {
  const factory = new IDBFactory();
  const store = createStore(() => factory);
  const record = conversation();
  await store.saveRecord(record);
  const copied = vi.fn();
  const term = vi.fn();
  const view = recordsView(copy, 'en', [record], record.id, {
    select() {}, delete() {}, term,
    async copy() { copied(recordText((await store.listRecords())[0], copy, 'en')); },
    update: (id, update) => store.updateRecord(id, update),
  });
  document.body.append(view);
  const title = view.querySelector<HTMLInputElement>('.record-title')!;
  expect(title.value).toMatch(/21 Nov 2026.*12:00/u);
  expect(view.querySelector('.record-open-count')?.textContent).toBe('2 for you');

  const [one, two] = view.querySelectorAll<HTMLInputElement>('.record-todo input');
  one.click();
  await vi.waitFor(() => expect(view.querySelector('.record-open-count')?.textContent).toBe('1 for you'));
  two.click();
  await vi.waitFor(() => expect(view.querySelector('.record-open-count')?.textContent).toBe(copy.recordAllDone));
  expect((await store.listRecords())[0].checkedPinIds).toEqual(['question-one', 'question-two']);

  title.value = 'Workshop planning';
  title.dispatchEvent(new Event('change'));
  const buttons = Array.from(view.querySelectorAll('button'));
  buttons.find((button) => button.textContent === copy.recordCopy)!.click();
  await vi.waitFor(() => expect(copied).toHaveBeenCalledOnce());
  const text: string = copied.mock.calls[0][0];
  expect(text).toMatch(/^Workshop planning\n/u);
  expect(text).toContain('21 Nov 2026');
  expect(text).toMatch(/\[x\].*Check the backlog tomorrow\? \(Sun 22 Nov\)/u);
  expect(view.querySelector('.record-list-title')?.textContent).toBe('Workshop planning');

  const controls = buttons.filter((button) => button.textContent === copy.recordShowSpeech);
  expect(controls).toHaveLength(1);
  const panel = view.querySelector<HTMLElement>('#record-speech-panel')!;
  expect(panel.hidden).toBe(true);
  controls[0].click();
  expect(panel.hidden).toBe(false);
  expect(panel.textContent).toContain(originalQuestion);
  expect(controls[0].getAttribute('aria-pressed')).toBe('true');
  expect(view.querySelector('.record-detail details')).toBeNull();
  expect((await store.listRecords())[0]).not.toHaveProperty('transcript');

  const terms = view.querySelectorAll<HTMLButtonElement>('.record-words .term');
  expect(Array.from(terms, (button) => button.textContent)).toEqual(record.words);
  terms[0].click();
  expect(term).toHaveBeenCalledWith('backlog', 'en', terms[0]);
});

it('copies checked and open states with the requested record language', () => {
  const record = { ...conversation(), checkedPinIds: ['question-one'] };
  const text = recordText(record, messages.ja, 'ja');
  expect(text).toContain('[x]');
  expect(text).toContain('[ ]');
  expect(text).toContain('11月22日');
  expect(text).toContain(messages.ja.forYou);
});

it.each([
  ['en', 'Requests and deadlines'],
  ['ja', '依頼と期限'],
] as const)('labels the record group and keeps deadlines under it in %s', (language, label) => {
  const record = conversation();
  record.pins.push({
    id: 'deadline-one', at: start + 20_000, kind: 'deadline', confidence: 0.95,
    evidence: 'The estimate is due by tomorrow.', due: '2026-11-22', dueText: 'tomorrow',
  });
  const localized = messages[language];
  const view = recordsView(localized, language, [record], record.id, {
    select() {}, delete() {}, term() {}, copy() {},
    async update() { return undefined; },
  });
  const heading = [...view.querySelectorAll('dt')].find((node) => node.textContent === label);
  expect(heading?.nextElementSibling?.querySelector('mark')?.textContent).toBe('tomorrow');
  expect(recordText(record, localized, language).split('\n')).toContain(label);
});
