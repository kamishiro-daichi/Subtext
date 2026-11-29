// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { practiceMessages } from '../i18n/practice';
import { messages } from '../i18n';
import { practiceView, type PracticeOptions } from './index';
import { practiceFinalRound, practiceScripts, type PracticeRound, type PracticeScenario } from './script';

const practiceRounds = practiceScripts.work.rounds;
import type { PlayPractice, PracticeTwin } from './session';

let view: ReturnType<typeof practiceView> | undefined;

afterEach(() => {
  view?.destroy();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function mount(overrides: Partial<PracticeOptions> = {}, scenario: PracticeScenario = 'work') {
  const player = { pause: vi.fn(), resume: vi.fn(), stop: vi.fn(), setSlower: vi.fn() };
  let callbacks!: Parameters<PlayPractice>[1];
  const played: string[][] = [];
  const play: PlayPractice = (ids, options) => {
    played.push([...ids]);
    callbacks = options;
    return player;
  };
  view = practiceView({ copy: messages.en, lang: 'en', play, onLeave: vi.fn(), ...overrides });
  document.body.append(view.main);
  if (scenario === 'work') view.main.querySelector<HTMLInputElement>('input[value=work]')?.click();
  const press = (name: string) => {
    const control = [...view!.main.querySelectorAll('button')].find((item) => item.textContent === name || item.getAttribute('aria-label') === name);
    expect(control, name).toBeDefined();
    control?.click();
  };
  return { ...view, press, player, played, get voice() { return callbacks; } };
}

function fakeLocalRecognizer() {
  const starts = vi.fn();
  const aborts = vi.fn();
  let current: Recognition;
  class Recognition {
    static async available(options: { processLocally: boolean }) {
      return options.processLocally ? 'available' : 'unavailable';
    }
    processLocally = false;
    onresult?: (event: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => void;
    start() {
      expect(this.processLocally).toBe(true);
      current = this;
      starts();
    }
    abort() { aborts(); }
  }
  vi.stubGlobal('SpeechRecognition', Recognition);
  function speak(transcript: string, isFinal: boolean) {
    current.onresult?.({ resultIndex: 0, results: [{ isFinal, 0: { transcript } }] });
  }
  return { starts, aborts, interim: (text: string) => speak(text, false), complete: (text: string) => speak(text, true) };
}

function observingTwin() {
  const event = vi.fn();
  const observe = vi.fn();
  const twin: PracticeTwin = {
    model: { observe, probabilityNew: () => 0.2 },
    line: (_text, _pins, at) => ({ at, features: ['number'], termIds: ['en:pilot'] }),
    event,
    lift: () => 1,
    advice: () => ({ reasons: [], glosses: [] }),
    tendency: () => 0,
    earlyGuesses: () => [],
    notMe: vi.fn(),
    newWords: () => [],
  };
  return { twin, event, observe };
}

it('breaks equal final round estimates in favor of the numbers and corrections round', () => {
  const even = { lift: () => 1, tendency: () => 0 };
  expect(practiceFinalRound('work', even).id).toBe('r3a');
  expect(practiceFinalRound('everyday', even).id).toBe('e3a');
  expect(practiceFinalRound('work', { ...even, lift: (feature) => feature === 'condition' ? 3 : 1 }).id).toBe('r3b');
  expect(practiceFinalRound('everyday', { ...even, tendency: (dimension) => dimension === 'words' ? 2 : 0 }).id).toBe('e3b');
});

function playRound(app: ReturnType<typeof mount>, plan: PracticeRound) {
  for (const spec of plan.lines) {
    const line = {...spec, text: spec.text.replaceAll('{name}', 'Sam')};
    app.voice.onLineStart(line);
    app.voice.onLineEnd(line);
    if (spec.addressed) app.press(spec.replies![0]);
  }
  app.voice.onDone();
}

it.each(['everyday', 'work'] as const)('plays the entire %s recording into one live session and offers checks after its memo', (scenario) => {
  const onKeep = vi.fn(async () => {});
  const app = mount({onKeep}, scenario);
  app.press('Begin');
  expect(app.main.matches('main.live')).toBe(true);
  const script = practiceScripts[scenario];
  const plans = [...script.rounds, script.variants[0]];
  for (const plan of plans) {
    expect(app.played.at(-1)).toEqual(plan.lines.map(line => line.id));
    expect(app.main.querySelector('.live-glance')).toBeTruthy();
    expect(app.main.querySelector('.practice-quiz')).toBeNull();
    playRound(app, plan);
  }
  expect(app.main.matches('.conversation-memo')).toBe(true);
  expect(app.main.textContent).not.toMatch(/you caught \d+ of/i);
  expect(onKeep).not.toHaveBeenCalled();
  app.press(practiceMessages.en.checkYourself);
  const questions = plans.flatMap(plan => plan.questions);
  questions.forEach((question, i) => {
    expect(app.main.querySelector('h1')?.textContent).toBe(question.question);
    app.press(question.options[question.answer]);
    expect(app.main.querySelector('.quiz-answer')?.getAttribute('aria-label')).toBe('Answer · ' + question.options[question.answer]);
    app.press(i === questions.length - 1 ? 'Done' : 'Next question');
  });
  expect(app.main.matches('.conversation-memo')).toBe(true);
  expect(app.main.querySelector('.memo-check')).toBeNull();
  app.press('Keep');
  expect(onKeep.mock.calls[0]).toEqual([expect.objectContaining({language: 'en', mode: 'demo', pins: expect.any(Array)})]);
});

it('shows spoken lines in the shared history with fictional speakers, pauses at an address and preserves the spoken name', () => {
  const onSuccess = vi.fn();
  const app = mount({name: 'Casey', onSuccess});
  app.press('Begin');
  const addressed = practiceRounds[0].lines.find(item => item.addressed)!;
  const line = {...addressed, text: addressed.text.replace('{name}', 'Casey')};
  app.voice.onLineEnd(line);
  expect(app.main.querySelector('.live-said')?.textContent).toContain('Avery');
  expect(app.main.querySelector('.live-said')?.textContent).toContain(line.text);
  expect(app.main.querySelector('.asked-label')?.textContent).toBe('Avery asked you');
  expect(app.main.querySelector('.asked-question')?.textContent).toContain('Casey,');
  expect(app.player.pause).toHaveBeenCalledOnce();
  app.press(addressed.replies![0]);
  expect(onSuccess).toHaveBeenCalledOnce();
  expect(app.player.resume).toHaveBeenCalledOnce();
});

it('keeps local recognition confined to the reply window', async () => {
  const recognizer = fakeLocalRecognizer();
  const app = mount();
  await vi.waitFor(() => expect(app.main.querySelector<HTMLButtonElement>('.mic-check')?.hidden).toBe(false));
  app.press('Begin');
  const addressed = practiceRounds[0].lines.find(line => line.addressed)!;
  app.voice.onLineEnd(addressed);
  expect(recognizer.starts).not.toHaveBeenCalled();
  app.press(practiceMessages.en.answerOutLoud);
  await vi.waitFor(() => expect(recognizer.starts).toHaveBeenCalledOnce());
  recognizer.interim('yes certainly');
  expect(app.main.querySelector('.practice-heard')?.textContent).toContain('yes certainly');
  recognizer.complete('yes');
  expect(app.main.querySelector('.asked')?.hasAttribute('hidden')).toBe(true);
  expect(recognizer.aborts).toHaveBeenCalledOnce();
  expect(app.player.resume).toHaveBeenCalledOnce();
});

it('offers slower playback and renders silent fallback lines, without changing the caption preference', () => {
  const persist = vi.fn();
  const app = mount({onCaptionsChange: persist});
  app.press('Begin');
  app.press('Slower');
  expect(app.player.setSlower).toHaveBeenCalledWith(true);
  app.voice.onUnavailable?.();
  const line = practiceRounds[0].lines[0];
  app.voice.onLineStart(line);
  expect(app.main.querySelector('.live-said')?.textContent).toContain(line.text);
  expect(app.main.querySelector('.recorded-no-audio')?.hasAttribute('hidden')).toBe(false);
  expect(persist).not.toHaveBeenCalled();
});

it.each([false, true])('learns explicit checkpoint answers only without captions (%s) and keeps raw text out of observations', async captions => {
  const {twin, observe, event} = observingTwin();
  const app = mount({twin, captions});
  app.press('Begin');
  const plan = practiceRounds[0];
  const [question] = plan.questions;
  app.voice.onLineEnd(plan.lines.find(item => item.id === question.target)!);
  app.press(messages.en.stopSave);
  app.press(practiceMessages.en.checkYourself);
  app.press(question.options[(question.answer + 1) % question.options.length]);
  app.press('Done');
  await vi.waitFor(() => expect(event.mock.calls.filter(([entry]) => entry.type === 'heard')).toHaveLength(1));
  const diagnostic = observe.mock.calls.filter(([entry]) => entry.observation?.type === 'diagnostic');
  expect(diagnostic.length).toBe(captions ? 0 : 1);
  expect(JSON.stringify([...event.mock.calls, ...observe.mock.calls])).not.toContain('The pilot budget');
});

it('stops observation opportunities when the memo replaces playback; stale speech callbacks cannot advance it', async () => {
  vi.useFakeTimers();
  try {
    const {twin, observe} = observingTwin();
    const app = mount({twin});
    app.press('Begin');
    const callbacks = app.voice;
    callbacks.onLineEnd(practiceRounds[0].lines[0]);
    await vi.advanceTimersByTimeAsync(8_000);
    app.press(messages.en.stopSave);
    callbacks.onDone();
    await vi.advanceTimersByTimeAsync(24_000);
    expect(app.main.matches('.conversation-memo')).toBe(true);
    expect(observe.mock.calls.filter(([entry]) => entry.observation?.type === 'silence')).toHaveLength(0);
  } finally { vi.useRealTimers(); }
});

it('chooses the adaptive ending using device-local tendencies and forgets the unkept recording on Delete', () => {
  const { twin } = observingTwin();
  twin.tendency = (d) => d === 'words' || d === 'logic' ? 1 : 0;
  const onKeep = vi.fn();
  const onLeave = vi.fn();
  const app = mount({twin, onKeep, onLeave}, 'everyday');
  app.press('Begin');
  for (const plan of practiceScripts.everyday.rounds) playRound(app, plan);
  const final = practiceFinalRound('everyday', twin);
  expect(app.played.at(-1)).toEqual(final.lines.map(line => line.id));
  playRound(app, final);
  app.press('Delete');
  expect(onLeave).toHaveBeenCalledOnce();
  expect(onKeep).not.toHaveBeenCalled();
});

it('records the same rewind and explicit lost-part observations while the recording plays', async () => {
  const {twin, observe, event} = observingTwin();
  const app = mount({twin}, 'everyday');
  app.press('Begin');
  const phrase = practiceScripts.everyday.rounds[1].lines.find(line => line.phrases?.length)!;
  playRound(app, practiceScripts.everyday.rounds[0]);
  app.voice.onLineEnd(phrase);
  app.press(messages.en.rewind);
  expect(app.main.querySelector('.explanation-quote')?.textContent).toContain(phrase.phrases![0]);
  const missed = app.main.querySelector<HTMLButtonElement>('.explanation-actions button:nth-child(2)')!;
  missed.click();
  await vi.waitFor(() => expect(observe.mock.calls.some(([entry]) => entry.observation?.type === 'part')).toBe(true));
  expect(event.mock.calls.some(([entry]) => entry.type === 'rewind')).toBe(true);
  expect(JSON.stringify(observe.mock.calls)).not.toContain(phrase.text);
});

it.each([false, true])('the recorded memo follows transcript opt-in (%s) and never records the listener reply', keepTranscript => {
  const onKeep = vi.fn<NonNullable<PracticeOptions['onKeep']>>(async () => {});
  const app = mount({onKeep, keepTranscript});
  app.press('Begin');
  const line = practiceRounds[0].lines.find(item => item.addressed)!;
  app.voice.onLineEnd(line);
  app.press(line.replies![0]);
  app.press(messages.en.stopSave);
  app.press('Keep');
  const record = onKeep.mock.calls[0][0];
  if (keepTranscript) expect(record.transcript).toEqual([{at: expect.any(Number), text: line.text}]);
  else expect(record.transcript).toBeUndefined();
});
