// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { practiceNavigation } from '../src/i18n/practice-navigation';
import { mount } from '../src/app';
import { messages } from '../src/i18n';
import { defaultSettings, store } from '../src/store';

const idb = new IDBFactory();
const availability = vi.fn<() => Promise<string>>();
class LocalSpeechStub {
  static available = availability;
  static install = vi.fn(async () => true);
  processLocally = false;
}

let root: HTMLElement;

beforeEach(async () => {
  vi.stubGlobal('indexedDB', idb);
  vi.stubGlobal('SpeechRecognition', LocalSpeechStub);
  availability.mockReset();
  await store.deleteEverything();
  await store.setSettings({ ...defaultSettings(), initialized: true });
  root = document.body.appendChild(document.createElement('div'));
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function deferredAvailability() {
  let finish!: (value: string) => void;
  const promise = new Promise<string>((resolve) => { finish = resolve; });
  return { promise, finish };
}

function primaryAction(): string | null {
  const buttons = root.querySelectorAll<HTMLButtonElement>('.start-main-actions button.primary');
  expect(buttons).toHaveLength(1);
  expect(buttons[0].disabled).toBe(false);
  return buttons[0].textContent;
}

function selectLanguage(lang: 'en' | 'ja'): void {
  const language = root.querySelector<HTMLSelectElement>('#start-conversation-language')!;
  language.value = lang;
  language.dispatchEvent(new Event('change'));
}

describe('the Start screen', () => {
  it('makes real conversation primary when local recognition is ready', async () => {
    const check = deferredAvailability();
    availability.mockReturnValueOnce(check.promise);
    mount(root);
    await vi.waitFor(() => expect(root.querySelector('h1')?.textContent).toBe('Catch what they really mean.'));
    expect(primaryAction()).toBe(messages.en.readMessage);
    const launch = root.querySelector<HTMLButtonElement>('#start-listening')!;
    const reason = root.querySelector<HTMLElement>('#speech-reason')!;
    expect(reason.hidden).toBe(true);
    launch.click();
    expect(reason.hidden).toBe(false);
    expect(launch.getAttribute('aria-describedby')).toBe(reason.id);
    expect(reason.textContent).toBe(messages.en.speechChecking);

    check.finish('available');
    await vi.waitFor(() => expect(primaryAction()).toBe(messages.en.startConversation));
    expect(reason.hidden).toBe(true);
  });

  it('rechecks a downloading pack when the user asks again', async () => {
    availability.mockResolvedValue('downloading');
    mount(root);
    await vi.waitFor(() => expect(root.querySelector('#speech-reason')?.textContent).toBe(messages.en.speechPackDownloading));
    const launch = root.querySelector<HTMLButtonElement>('#start-listening')!;
    launch.click();
    await vi.waitFor(() => expect(availability).toHaveBeenCalledTimes(2));
    expect(root.querySelector<HTMLElement>('#speech-reason')!.hidden).toBe(false);
    availability.mockResolvedValue('available');
    launch.click();
    await vi.waitFor(() => expect(root.querySelector('.notice-view')).not.toBeNull());
  });

  it('returns keyboard focus to conversation start after a local pack is installed', async () => {
    availability.mockResolvedValue('downloadable');
    mount(root);
    await vi.waitFor(() => expect(root.querySelector('#speech-reason')?.textContent).toBe(messages.en.speechPackMissing));
    const launch = root.querySelector<HTMLButtonElement>('#start-listening')!;
    const install = root.querySelector<HTMLButtonElement>('#speech-reason + button')!;
    launch.click();
    await vi.waitFor(() => expect(install.hidden).toBe(false));
    availability.mockResolvedValue('available');
    install.focus();
    install.click();
    await vi.waitFor(() => expect(document.activeElement).toBe(launch));
    expect(install.hidden).toBe(true);
    expect(LocalSpeechStub.install).toHaveBeenCalledWith({ langs: ['en-US'], processLocally: true });
  });

  it('keeps reading a message primary when a stale language check reports available', async () => {
    const stale = deferredAvailability();
    const current = deferredAvailability();
    availability.mockResolvedValueOnce('available').mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce('available').mockReturnValueOnce(current.promise);
    mount(root);
    await vi.waitFor(() => expect(primaryAction()).toBe(messages.en.startConversation));
    selectLanguage('ja');
    expect(primaryAction()).toBe(messages.en.readMessage);
    selectLanguage('en');
    selectLanguage('ja');
    stale.finish('available');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(primaryAction()).toBe(messages.en.readMessage);

    current.finish('unavailable');
    const reason = root.querySelector<HTMLElement>('#speech-reason')!;
    await vi.waitFor(() => expect(reason.textContent).toBe(messages.en.speechDisabled));
    expect(reason.hidden).toBe(true);
    root.querySelector<HTMLButtonElement>('#start-listening')!.click();
    expect(reason.hidden).toBe(false);
    expect(primaryAction()).toBe(messages.en.readMessage);
  });
});

it('opens Start with both cloud gates off and remembers the language chosen under More', async () => {
  await store.deleteEverything();
  availability.mockResolvedValue('available');
  mount(root);
  await vi.waitFor(() => expect(root.querySelector('.start-title')).not.toBeNull());
  expect(root.querySelector('#age-confirmation')).toBeNull();
  const ui = root.querySelector<HTMLSelectElement>('.start-more #ui-language')!;
  ui.value = 'ja';
  ui.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(root.querySelector('h1')?.textContent).toBe(messages.ja.startTitle));
  expect(document.activeElement?.id).toBe('ui-language');
  expect(await store.getSettings()).toMatchObject({ uiLanguage: 'ja', ownName: '', ageConfirmed: false, regionConfirmed: false });
});

it('shows the sample phrase and its usual meaning on first view', async () => {
  availability.mockResolvedValue('available');
  mount(root);
  await vi.waitFor(() => expect(root.querySelector('.sample-meaning')?.textContent).toBe(messages.en.startMeaning));
  expect(root.querySelector('.sample-quote')?.getAttribute('lang')).toBe('en');
  expect(root.querySelector('.start-deep')?.previousElementSibling?.classList.contains('line')).toBe(true);
});

it('offers reading a message as a main action and practice one tap away', async () => {
  availability.mockResolvedValue('unavailable');
  mount(root);
  await vi.waitFor(() => expect(primaryAction()).toBe(messages.en.readMessage));
  expect(root.querySelector('.start-practice')?.textContent).toBe(practiceNavigation.en.action);
  expect(root.querySelector('.start-practice')?.classList.contains('primary')).toBe(false);
  root.querySelector<HTMLButtonElement>('.start-read')!.click();
  expect(root.querySelector('h1')?.textContent).toBe(messages.en.readMessage);
});

it('opens the term hints tool from an accessible link', async () => {
  availability.mockResolvedValue('available');
  mount(root);
  await vi.waitFor(() => expect(root.querySelectorAll('.start-tools a')).toHaveLength(1));
  const hints = root.querySelector<HTMLAnchorElement>('.start-tools a[href="#term-hints"]');
  hints?.click();
  expect(root.querySelector('h1')?.textContent).toBe(messages.en.hintTitle);
});

it('persists a large text size and applies it when the app is opened again', async () => {
  availability.mockResolvedValue('unavailable');
  mount(root);
  await vi.waitFor(() => expect(root.querySelector('.start-title')).not.toBeNull());
  await vi.waitFor(() => expect(document.documentElement.dataset.text).toBe('normal'));
  const settings = Array.from(root.querySelectorAll('button')).find((button) => button.textContent === messages.en.settings);
  settings?.click();
  const size = root.querySelector<HTMLSelectElement>('#text-size')!;
  expect(root.querySelector('label[for="text-size"]')?.textContent).toBe(messages.en.textSize);
  size.value = 'large';
  root.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();

  await vi.waitFor(() => expect(root.querySelector('.start-title')).not.toBeNull());
  expect(await store.getSettings()).toMatchObject({ textSize: 'large' });

  delete document.documentElement.dataset.text;
  mount(root);
  await vi.waitFor(() => expect(document.documentElement.dataset.text).toBe('large'));
});

it('prioritizes listening on a device that supports both actions', async () => {
  const synth = Object.assign(new EventTarget(), { getVoices: () => [
    {voiceURI: 'fictional-local', name: 'Fictional', lang: 'en-US', localService: true},
  ] });
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', class {});
  availability.mockResolvedValue('available');
  mount(root);
  await vi.waitFor(() => expect(primaryAction()).toBe(messages.en.startConversation));
  expect(primaryAction()).toBe(messages.en.startConversation);
  expect(root.querySelector('.start-demo')?.classList.contains('primary')).toBe(false);
  expect(root.querySelector('.start-main-actions button')?.textContent).toBe(messages.en.startConversation);
});

it('shows the example the way the live screen does and links to the source', async () => {
  availability.mockResolvedValue('available');
  mount(root);
  await vi.waitFor(() => expect(root.querySelector('.start-catch')).not.toBeNull());
  expect(root.querySelector('.start-intro .start-said .sample-quote')?.textContent).toBe(messages.en.startSample);
  expect(root.querySelector('.start-catch .glance-label')?.textContent).toBe('Usually means');
  expect(root.querySelector('.said-place')?.textContent).toBe(messages.en.startPlace);
  expect(root.querySelector('.sample-say .say-text')?.textContent).toBe('So you might not make it?');
  // The other scenes load after the first is on screen.
  await vi.waitFor(() => expect(root.querySelectorAll('.start-scene-pick')).toHaveLength(5));
  const picks = [...root.querySelectorAll<HTMLButtonElement>('.start-scene-pick')];
  expect(picks.map((pick) => pick.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false', 'false']);
  picks[1]!.click();
  expect(root.querySelector('.start-catch-card')?.getAttribute('data-kind')).toBe('asked');
  expect(root.querySelector('.said-place')?.textContent).toBe('In office hours');
  expect(root.querySelector('.sample-say .say-text')?.textContent).toBe('Just to check: Friday at 3 pm, right?');
  picks[4]!.click();
  expect(root.querySelector('.start-catch-card')?.getAttribute('data-kind')).toBe('changed');
  expect(root.querySelector('.start-catch del')?.textContent).toBe('3:00 p.m.');
  expect(root.querySelector('.said-place')?.textContent).toBe('Planning a group project');
  expect(root.querySelector<HTMLAnchorElement>('.start-about a')?.href).toContain('github.com');
});
