// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { mount } from '../src/app';
import { lookupTerm } from '../src/dict';
import { messages } from '../src/i18n';
import { twinMessages } from '../src/i18n/twin';
import { twinProfileMessages } from '../src/i18n/twin-profile';
import { store } from '../src/store';

const copy = messages.en;
const profileCopy = twinProfileMessages.en;

function button(parent: ParentNode, label: string): HTMLButtonElement {
  const control = [...parent.querySelectorAll('button')].find((candidate) => candidate.textContent === label);
  if (!control) throw new Error(`Missing button "${label}"`);
  return control;
}

function openProfile(root: HTMLElement): HTMLDialogElement {
  button(root, twinMessages.en.howYouListen).click();
  const dialog = root.querySelector<HTMLDialogElement>('dialog[open]');
  if (!dialog) throw new Error('Missing listening profile');
  return dialog;
}

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'));
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('compares fictional demo listeners and only learns when listening as You', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubEnv('VITE_FIREBASE_CONFIG', '');
  vi.stubEnv('VITE_RECAPTCHA_ENTERPRISE_KEY', '');
  const root = document.body.appendChild(document.createElement('div'));
  mount(root);
  await vi.waitFor(() => expect(root.querySelector('h1')?.textContent).toBe(copy.startTitle));
  const before = await store.getTwin();

  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date(2026, 10, 21, 12));
  button(root, copy.startDemo).click();
  expect(root.querySelector('h1')?.textContent).toBe(copy.demoMeeting);

  const alex = button(root.querySelector('.persona')!, 'Alex');
  const mika = button(root.querySelector('.persona')!, 'Mika');
  expect(alex.getAttribute('aria-pressed')).toBe('true');
  const vendor = lookupTerm('vendor', 'en')!;
  const vendorRow = () => [...root.querySelectorAll('.pin-rows [data-pin-id]')]
    .find((row) => row.textContent?.toLowerCase().includes(vendor.term.toLowerCase()));
  const originalRowId = vendorRow()?.getAttribute('data-pin-id');
  expect(originalRowId).toBeTruthy();
  expect(vendorRow()?.querySelector('.row-gloss')?.textContent).toContain(vendor.gloss);
  button(root, copy.rewind).click();
  expect(root.querySelector('.explanation-quote mark')?.textContent?.toLowerCase()).toContain(vendor.term.toLowerCase());
  button(root, copy.backToLive).click();

  await vi.advanceTimersByTimeAsync(8_000);
  mika.click();
  expect(mika.getAttribute('aria-pressed')).toBe('true');
  expect(alex.getAttribute('aria-pressed')).toBe('false');
  expect(vendorRow()?.getAttribute('data-pin-id')).toBe(originalRowId);
  expect(vendorRow()?.querySelector('.row-gloss')).toBeNull();
  button(root, copy.rewind).click();
  expect(root.querySelector('.explanation-why')?.textContent).toMatch(/correct/i);
  button(root, copy.backToLive).click();

  const fiction = openProfile(root);
  expect(fiction.textContent).toContain(profileCopy.fictional);
  expect(fiction.textContent).toContain('Mika often loses track of numbers, dates and times.');
  expect([...fiction.querySelectorAll('.twin button')]).toHaveLength(0);
  button(fiction, copy.close).click();
  expect(await store.getTwin()).toEqual(before);

  const you = button(root.querySelector('.persona')!, copy.pinYou);
  you.click();
  expect(you.getAttribute('aria-pressed')).toBe('true');
  await vi.advanceTimersByTimeAsync(56_000);
  button(root, copy.rewind).click();
  button(root, copy.backToLive).click();
  button(root, copy.rewind).click();

  button(root, copy.backToLive).click();
  const real = openProfile(root);
  expect(real.querySelector('[data-statement="firm"], [data-statement="strength"]')).toBeNull();
  expect(button(real, profileCopy.export)).toBeTruthy();
  expect(real.textContent).toContain(profileCopy.intro);

  const persisted = await store.getTwin();
  expect(persisted.totals).toMatchObject({ lines: 8, asks: 2, misses: 2, askedLines: 2 });
  expect(persisted.features.number).toMatchObject({ exposures: 3, misses: 2, events: 2 });
  expect(persisted.listener.lastConversationAt).toBe(Date.now() - 56_000);
  expect(persisted.listener.evidence.figures.misses).toBeGreaterThan(0);
  expect(Object.values(persisted.listener.evidence).reduce((sum, { misses }) => sum + misses, 0)).toBeCloseTo(1.2, 12);
  expect(JSON.stringify(persisted.listener)).not.toContain('Latency fell');
});
