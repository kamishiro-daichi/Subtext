// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { messages } from '../i18n';
import type { ListenerContext } from '../model/listener';
import { personaTwin } from '../twin/personas';
import { listenerSummary } from '../twin/summary';
import { createTwin, updateTwin, type TwinEvent } from '../twin';
import { twinProfile } from './twin-profile';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function fixture() {
  return updateTwin(createTwin(), { type: 'calibrate', words: [{ id: 'en:029', level: 1, known: true }], priorFeatures: ['number'] });
}

it('shows setup evidence and lets the user correct statements and word states', async () => {
  let state = fixture();
  const seen: TwinEvent[] = [];
  const openGrowth = vi.fn();
  const profile = twinProfile({ lang: 'en', copy: messages.en, state: () => state, openGrowth,
    async change(event) { seen.push(event); state = updateTwin(state, event); }, async deleteTwin() {},
  });
  document.body.append(profile);
  expect(profile.textContent).toContain('You told us you often lose track of numbers, dates and times.');
  expect(profile.textContent).toContain('From setup');
  expect(profile.textContent).toContain('From the word check');
  [...profile.querySelectorAll('button')].find((control) => control.textContent === 'Conversations that went well')?.click();
  expect(openGrowth).toHaveBeenCalledOnce();
  profile.querySelector<HTMLButtonElement>('[data-twin-focus="figures-weakness-suppress"]')!.click();
  await vi.waitFor(() => expect(profile.textContent).toContain('You marked numbers, dates and times as “Not me”.'));
  profile.querySelector<HTMLButtonElement>('[data-twin-focus="figures-weakness-forget"]')!.click();
  await vi.waitFor(() => expect(profile.textContent).toContain('No listening patterns yet.'));
  profile.querySelector<HTMLElement>('.twin-word-edit summary')?.click();
  const word = profile.querySelector<HTMLSelectElement>('select')!;
  word.value = 'learning';
  word.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(profile.textContent).toContain('Set by you'));
  expect(seen).toContainEqual({ type: 'word-correction', termId: 'en:029', state: 'learning' });
  expect(document.activeElement).toBe(profile.querySelector('.twin-word-edit summary'));
});

function label(state: ReturnType<typeof createTwin>, slot: ListenerContext, missed: boolean) {
  return updateTwin(state, { type: 'listener-observation', observation: { type: 'diagnostic', slot, missed } });
}

const figures: ListenerContext = { dimension: 'figures', load: 1, backlog: 0 };
const logic: ListenerContext = { dimension: 'logic', load: 1.5, backlog: 0.5 };

it('labels sparse practice evidence as an early guess without claiming the listener asked twice', () => {
  const state = label(fixture(), figures, true);
  const profile = twinProfile({ lang: 'en', copy: messages.en, state: () => state, change: vi.fn(), deleteTwin: vi.fn() });
  const early = profile.querySelector('[data-statement="early"]');
  expect(state.totals.asks).toBe(0);
  expect(early?.textContent).toContain('Early guess');
  expect(early?.textContent).toContain('You may lose track of numbers, dates and times.');
  expect(profile.querySelector('.profile-evidence')?.textContent).toContain('One part you chose or practice answer.');
  expect(profile.querySelector('[data-statement="firm"]')).toBeNull();
  expect(listenerSummary(state, 'en', { shortLines: false, annotateHardWords: false }).text).toBe('Use clear wording for the listener.');
});

it('describes firm weaknesses and strengths with explicit observations and lets the user correct them', async () => {
  let state = createTwin();
  for (let observation = 0; observation < 25; observation++) {
    state = label(label(state, figures, true), logic, false);
  }
  const profile = twinProfile({ lang: 'en', copy: messages.en, state: () => state,
    async change(event) { state = updateTwin(state, event); }, async deleteTwin() {},
  });
  document.body.append(profile);
  expect(profile.querySelector('.profile-evidence')?.textContent).toContain('25 parts you chose or practice answers.');
  expect(profile.querySelector('.profile-evidence')?.textContent).toContain('25 answers that matched the target.');
  expect(listenerSummary(state, 'en', { shortLines: false, annotateHardWords: false }).text).toContain('numbers, dates and deadlines');
  profile.querySelector<HTMLButtonElement>('[data-twin-focus="logic-strength-confirm"]')!.click();
  await vi.waitFor(() => expect(profile.querySelector('[data-twin-focus="logic-strength-confirm"]')?.getAttribute('aria-pressed')).toBe('true'));
  profile.querySelector<HTMLButtonElement>('[data-twin-focus="logic-strength-suppress"]')!.click();
  await vi.waitFor(() => expect(profile.textContent).toContain('You marked the strength for conditions and negatives as “Not me”.'));
  expect(profile.querySelector('[data-statement="strength"]')).toBeNull();
  profile.querySelector<HTMLButtonElement>('[data-twin-focus="logic-strength-forget"]')!.click();
  await vi.waitFor(() => expect(state.listener.evidence.logic.seen).toBe(0));
});

it('shows the two self-check sentences only from ten asks and keeps fictional profiles read-only', () => {
  let state = fixture();
  const options = { lang: 'en' as const, copy: messages.en, state: () => state, change: vi.fn(), deleteTwin: vi.fn() };
  const before = twinProfile(options);
  expect(before.textContent).not.toContain('How well it guesses');
  state = { ...state, totals: { ...state.totals, asks: 10, flaggedLines: 15, askedLines: 12, flaggedAsked: 7 } };
  const user = twinProfile(options);
  expect(user.textContent).toContain('Of the 15 lines it pointed out, you asked about 7.');
  expect(user.textContent).toContain('Of the 12 lines you asked about, it had already pointed out 7.');
  const fictional = twinProfile({ ...options, state: () => personaTwin('mika'), persona: 'Mika', embedded: true });
  expect(fictional.textContent).toContain('Fictional listener for the demo');
  expect(fictional.textContent).toContain('Mika often loses track of numbers, dates and times.');
  expect(fictional.querySelector('h1, button, select, input')).toBeNull();
});

it('exports the posterior, daily snapshots and memories in a local file', async () => {
  const state = fixture();
  state.snapshots.push({ at: 1234, means: { ...state.listener.means } });
  state.memories.push({
    id: 'example', startedAt: 1234, durationMs: 30_000, practice: true, lines: 1, outside: 0,
    note: 'I asked for a moment to catch up.',
    moments: [{ kind: 'figure', mode: 'repair', value: 0.6, loads: [0, 0, 1] }],
  });
  const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:local-profile');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.download).toBe('subtext-listening-twin.json');
  });
  const profile = twinProfile({ lang: 'en', copy: messages.en, state: () => state, change: vi.fn(), deleteTwin: vi.fn() });
  const exportButton = [...profile.querySelectorAll('button')].find((button) => button.textContent === 'Export as JSON');
  expect(exportButton).toBeDefined();
  exportButton?.click();
  expect(click).toHaveBeenCalledOnce();
  const [file] = createUrl.mock.calls[0];
  expect(JSON.parse(await (file as Blob).text())).toMatchObject({
    listener: state.listener, snapshots: state.snapshots, memories: state.memories,
  });
});
