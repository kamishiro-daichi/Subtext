// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { mount } from '../src/app';
import { messages } from '../src/i18n';
import { memoryMessages } from '../src/i18n/memory';
import { practiceMessages } from '../src/i18n/practice';
import { practiceNavigation } from '../src/i18n/practice-navigation';
import { successValue } from '../src/model/memory';
import { practiceSource } from '../src/practice/script';
import * as voices from '../src/practice/voices';
import { defaultSettings, store } from '../src/store';
import * as help from '../src/ui/model-help';

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'));
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function control(root: HTMLElement, label: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find(({ textContent }) => textContent === label);
  if (!found) throw new Error(`Missing button "${label}"`);
  return found;
}

it.each(['Keep', 'Delete'])('%s controls storage of the recorded memo, its optional note and its success moments', async decision => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  await store.deleteEverything();
  vi.stubEnv('VITE_FIREBASE_CONFIG', '');
  vi.stubEnv('VITE_RECAPTCHA_ENTERPRISE_KEY', '');
  const fetch = vi.fn(() => { throw new Error('The keyless practice attempted a network request'); });
  vi.stubGlobal('fetch', fetch);
  const name = 'Local Fictional Listener';
  await store.setSettings({ ...defaultSettings(), initialized: true, ownName: name });
  let plan: readonly string[] = [];
  let playback!: Parameters<typeof voices.playPractice>[1];
  vi.spyOn(voices, 'playPractice').mockImplementation((ids, options) => {
    plan = ids;
    playback = options;
    return { pause() {}, resume() {}, stop() {}, setSlower() {} };
  });
  vi.spyOn(help, 'modelRowHelp').mockReturnValue({
    decision: { level: 3, threshold: 0.95, probabilities: [0.25, 0.25, 0.5, 0.8], requiresRepair: true },
    glosses: [],
    restatement: 'Check the original detail.',
  });

  const root = document.body.appendChild(document.createElement('div'));
  const t = practiceMessages.en;
  const noteCopy = memoryMessages.en;
  mount(root);
  await vi.waitFor(() => expect(root.querySelector('h1')?.textContent).toBe(messages.en.startTitle));
  control(root, practiceNavigation.en.action).click();
  await vi.waitFor(() => expect(control(root, t.begin)).toBeTruthy());
  control(root, t.begin).click();

  for (let index = 0; index < 3; index++) {
    if (index === 1) playback.onUnavailable?.();
    for (const id of plan) {
      const { line } = practiceSource(id)!;
      const spoken = { ...line, text: line.text.replaceAll('{name}', name) };
      playback.onLineStart(spoken);
      playback.onLineEnd(spoken);
      if (line.addressed) control(root, line.replies![0]).click();
    }
    playback.onDone();
    expect(root.querySelector('.practice-quiz')).toBeNull();
  }

  const prompt = root.querySelector<HTMLInputElement>('.memory-prompt input')!;
  prompt.value = 'My optional note';
  control(root, noteCopy.addNote).click();
  expect((await store.getTwin()).memories).toHaveLength(0);
  expect(await store.listRecords()).toHaveLength(0);
  control(root, t.checkYourself).click();
  for (let i = 0; i < 6; i++) {
    control(root, t.unsure).click();
    control(root, i === 5 ? 'Done' : t.nextQuestion).click();
  }
  expect((await store.getTwin()).memories).toHaveLength(0);
  control(root, decision).click();
  if (decision === 'Delete') {
    await vi.waitFor(() => expect(root.querySelector('h1')?.textContent).toBe(messages.en.startTitle));
    expect((await store.getTwin()).memories).toHaveLength(0);
    expect(await store.listRecords()).toHaveLength(0);
    return;
  }
  await vi.waitFor(async () => {
    const { memories } = await store.getTwin();
    expect(memories).toHaveLength(1);
    expect(memories[0]).toMatchObject({
      practice: true,
      note: 'My optional note',
      lines: 18,
      moments: [
        { kind: 'addressed', mode: 'help', value: successValue(0.25, 0.8).value },
        { kind: 'addressed', mode: 'help', value: successValue(0.25, 0.8).value },
        { kind: 'addressed', mode: 'help', value: successValue(0.25, 0.8).value },
      ],
    });
    const raw = JSON.stringify(memories);
    expect(raw).not.toContain(name);
    expect(raw).not.toContain('e1-5');
    expect(raw).not.toContain('pick up the cake');
    expect(raw).not.toContain('Sure');
  });
  control(root, noteCopy.link).click();
  expect(root.querySelector('h1')?.textContent).toBe(noteCopy.title);
  expect(root.textContent).toContain('My optional note');
  expect(fetch).not.toHaveBeenCalled();
});
