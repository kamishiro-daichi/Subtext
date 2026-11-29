// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import * as ai from '../src/ai';
import * as guard from '../src/ai/guard';
import { mount } from '../src/app';
import { lookupTerm } from '../src/dict';
import { memoMessages } from '../src/i18n/memo';
import { messages } from '../src/i18n';
import { store } from '../src/store';

const copy = messages.en;
const question = 'What do you think?';
const request = 'Please send the fictional estimate by next Friday.';
const transcriptOnly = 'The projector is on the table.';
const utterances = [question, request, transcriptOnly];

interface SpeechResult {
  isFinal: boolean;
  0: { transcript: string };
}

class LocalSpeechStub {
  static current: LocalSpeechStub | undefined;
  static async available(): Promise<string> { return 'available'; }
  processLocally = false;
  onresult: ((event: { resultIndex: number; results: SpeechResult[] }) => void) | null = null;
  start(): void { LocalSpeechStub.current = this; }
  abort(): void { LocalSpeechStub.current = undefined; }
}

const idb = new IDBFactory();
let root: HTMLElement;
let fetchTrap: Mock<typeof fetch>;
let clipboard: Mock<Clipboard['writeText']>;

beforeEach(async () => {
  vi.stubGlobal('indexedDB', idb);
  vi.stubGlobal('SpeechRecognition', LocalSpeechStub);
  vi.stubEnv('VITE_FIREBASE_CONFIG', JSON.stringify({ apiKey: 'test-key', projectId: 'test-project', appId: 'test-app' }));
  vi.stubEnv('VITE_RECAPTCHA_ENTERPRISE_KEY', 'test-site-key');
  fetchTrap = vi.fn<typeof fetch>(() => { throw new Error('Private meeting attempted a network request'); });
  vi.stubGlobal('fetch', fetchTrap);
  clipboard = vi.fn<Clipboard['writeText']>(async () => {});
  vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(clipboard);
  await store.deleteEverything();
  await store.updateTwin({ type: 'word-correction', termId: lookupTerm('Estimate', 'en')!.id, state: 'unknown' });
  // A dated request needs H3 for this returning listener, exercising both device guards.
  await store.updateTwin({ type: 'listener-observation', observation: {
    type: 'diagnostic', slot: { dimension: 'figures', load: 1, backlog: 0 }, missed: true,
  } });
  root = document.body.appendChild(document.createElement('div'));
});

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'));
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function labeledButton(label: string): HTMLButtonElement {
  const match = Array.from(root.querySelectorAll('button')).find((button) => (button.getAttribute('aria-label') ?? button.textContent) === label);
  if (!match) throw new Error(`Missing button ${label}`);
  return match;
}

function headingIs(text: string): void {
  expect(root.querySelector('h1')?.textContent).toBe(text);
}

function showsRules(): void {
  expect(root.querySelector('header .source-badge')?.textContent).toBe(copy.sourceRules);
}

async function beginMeeting(lines = utterances): Promise<void> {
  mount(root);
  await vi.waitFor(() => {
    headingIs(copy.startTitle);
    expect(labeledButton(copy.startConversation).disabled).toBe(false);
  });
  expect(root.textContent).not.toContain(copy.aiUnconfigured);
  labeledButton(copy.startConversation).click();
  headingIs(copy.participantQuestion);
  expect(labeledButton(copy.startConversation).disabled).toBe(true);
  root.querySelector<HTMLInputElement>('#participant-confirm')!.click();
  labeledButton(copy.startConversation).click();
  headingIs(copy.liveMeeting);
  await vi.waitFor(() => expect(LocalSpeechStub.current?.processLocally).toBe(true));
  LocalSpeechStub.current!.onresult!({
    resultIndex: 0,
    results: lines.map((transcript) => ({ isFinal: true, 0: { transcript } })),
  });
  expect(root.querySelector('.pin-question_to_me')?.textContent).toContain(question);
  expect(root.querySelector('.pin-question_to_me')?.getAttribute('data-help-level')).toBe('0');
  expect(root.querySelector('.pin-request')?.getAttribute('data-help-level')).toBe('3');
  expect(root.querySelector('.pin-request')?.textContent).toContain('Send the fictional estimate');
  showsRules();
}

function rewind(): void {
  labeledButton(copy.rewind).click();
  expect(root.querySelectorAll('.explanation-quote')).toHaveLength(1);
  expect(root.querySelector('.explanation-quote')?.textContent).toBe(request);
  expect(root.querySelector('.explanation-quote mark')).toBeTruthy();
  expect(root.querySelector('.explanation')?.textContent).not.toContain(transcriptOnly);
  showsRules();
}

async function verifySavedRecord(): Promise<void> {
  labeledButton(copy.stopSave).click();
  headingIs(memoMessages.en.title);
  expect(await store.listRecords()).toEqual([]);
  labeledButton(memoMessages.en.keep).click();
  await vi.waitFor(() => headingIs(copy.records));
  expect(LocalSpeechStub.current).toBeUndefined();
  expect(root.textContent).toContain(copy.recordSaved);
  expect(root.textContent).toContain(question);
  expect(root.textContent).toContain('Send the fictional estimate');
  expect(root.textContent).not.toContain(transcriptOnly);
  expect(root.textContent).not.toContain(copy.aiAdjusted);
  showsRules();

  const records = await store.listRecords();
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({ mode: 'meeting', pins: expect.arrayContaining([
    expect.objectContaining({ kind: 'question_to_me', evidence: question }),
    expect.objectContaining({ kind: 'request', evidence: request }),
  ]) });
  expect(records[0]).not.toHaveProperty('transcript');
  expect(records[0].pins.every((pin) => pin.inferenceSource === undefined)).toBe(true);
  labeledButton(copy.recordCopy).click();
  expect(clipboard).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Send the fictional estimate'));
  const copied = clipboard.mock.calls[0]?.[0];
  expect(copied).toContain(question);
  expect(copied).not.toContain(transcriptOnly);
  expect(copied).not.toContain(copy.aiAdjusted);
  expect(fetchTrap).not.toHaveBeenCalled();
}

describe('private meeting from the app entry point', () => {

  it('counts only displayed row help as a self-check flag', async () => {
    const unpinned = 'The stakeholders discussed the baseline and readout during the conversation about planning.';
    await beginMeeting([question, request, unpinned]);
    expect(root.querySelectorAll('[data-pin-id]')).toHaveLength(2);
    expect(root.querySelectorAll('[data-pin-id][data-help-level="3"]')).toHaveLength(1);
    const learned = await store.getTwin();
    expect(learned.totals).toMatchObject({ lines: 3, flaggedLines: 1 });
  });

  it('shows a local Words row for an unpinned phrase without adding the line to the saved pins', async () => {
    await store.updateTwin({ type: 'listener-observation', observation: {
      type: 'diagnostic', slot: { dimension: 'words', load: 1, backlog: 0 }, missed: true,
    } });
    const spoken = "Fair enough, let's go.";
    await beginMeeting([question, request, spoken]);
    const row = root.querySelector('.pin-words');
    expect(row?.querySelector('.row-what')?.textContent).toBe(spoken);
    expect(row?.querySelector('.row-gloss')?.textContent).toContain('Usually means I accept that as a reasonable point');
    labeledButton(copy.stopSave).click();
    labeledButton(memoMessages.en.keep).click();
    await vi.waitFor(() => headingIs(copy.records));
    const [record] = await store.listRecords();
    expect(record.pins).toHaveLength(2);
    expect(JSON.stringify(record)).not.toContain(spoken);
    expect(fetchTrap).not.toHaveBeenCalled();
  });

  it.each([undefined, 'downloadable', 'downloading', 'unavailable'] as const)(
    'keeps pins, rewind and saved records local with LanguageModel availability %s',
    async (availability) => {
      const probe = vi.spyOn(guard, 'isDeviceModelAvailable');
      if (availability === undefined) {
        expect('LanguageModel' in window).toBe(false);
      } else {
        vi.stubGlobal('LanguageModel', { availability: async () => availability });
      }
      await beginMeeting();
      rewind();
      expect(probe.mock.calls).toEqual([['en']]);
      await verifySavedRecord();
    },
  );

  it('rejects a cloud-tagged H3 reply before rendering or saving it and never asks for pin generation', async () => {
    const meeting = vi.fn<ReturnType<typeof ai.createAi>['meeting']>(async () => null);
    const create = ai.createAi;
    const recap = vi.fn<ReturnType<typeof ai.createAi>['recap']>(async () => ({
      source: 'in_cloud', lines: [{ source: 0, text: request }], glosses: [],
    }));
    vi.spyOn(ai, 'createAi').mockImplementation((...args) => ({ ...create(...args), meeting, recap }));
    await beginMeeting();
    rewind();
    await vi.waitFor(() => expect(recap).toHaveBeenCalledTimes(1));
    expect(recap.mock.calls[0][0]).toEqual([request]);
    expect(meeting).not.toHaveBeenCalled();
    expect(root.querySelector('.rewind-panel .ai-detail')).toBeNull();
    expect(root.textContent).not.toContain(copy.aiAdjusted);
    showsRules();
    labeledButton(copy.backToLive).click();
    expect(root.querySelector('.pin-question_to_me')?.textContent).not.toContain(copy.aiAdjusted);
    showsRules();
    await verifySavedRecord();
  });
});

it('keeps a confirmed live repair as private numeric evidence without a verbatim line', async () => {
  await beginMeeting();
  rewind();
  root.querySelector<HTMLButtonElement>('.everything-said')!.click();
  const disclosure = root.querySelector<HTMLDetailsElement>('.pin-request .row-disclosure')!;
  disclosure.open = true;
  disclosure.dispatchEvent(new Event('toggle'));
  labeledButton('I lost this: the term, estimate').click();
  const date = labeledButton('I lost this: the date, next Friday');
  date.click();
  const repair = date.closest('.which-part')?.querySelector<HTMLButtonElement>('.repair-controls .button');
  expect(repair?.textContent).toBe('I asked, and got it');
  repair?.click();
  await verifySavedRecord();
  const memories = (await store.getTwin()).memories;
  expect(memories).toHaveLength(1);
  expect(memories?.[0]).toMatchObject({
    practice: false,
    moments: [{ kind: 'date', mode: 'repair', value: expect.any(Number), loads: expect.any(Array) }],
  });
  expect(JSON.stringify(memories)).not.toContain(request);
  expect(JSON.stringify(memories)).not.toContain('next Friday');
});

it('discards the stopped meeting without saving a record or conversation memory', async () => {
  await beginMeeting();
  labeledButton(copy.stopSave).click();
  headingIs(memoMessages.en.title);
  expect(LocalSpeechStub.current).toBeUndefined();
  labeledButton(memoMessages.en.remove).click();
  headingIs(copy.startTitle);
  expect(await store.listRecords()).toEqual([]);
  expect((await store.getTwin()).memories ?? []).toEqual([]);
  expect(fetchTrap).not.toHaveBeenCalled();
});
