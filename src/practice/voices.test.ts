import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { playPractice, practiceVoices, watchPracticeVoices, type PracticePlayback } from './voices';

class Utterance {
  lang = '';
  voice?: SpeechSynthesisVoice;
  rate = 1;
  pitch = 1;
  onstart?: () => void;
  onend?: () => void;
  onerror?: () => void;

  constructor(readonly text: string) {}
}

class Synth extends EventTarget {
  voices: SpeechSynthesisVoice[] = [];
  getVoices = () => this.voices;
  speak = vi.fn<(utterance: Utterance) => void>();
  pause = vi.fn();
  resume = vi.fn();
  cancel = vi.fn();

  get spoken(): Utterance[] { return this.speak.mock.calls.map(([utterance]) => utterance); }
}

const voice = (id: string, localService: boolean, lang = 'en-US'): SpeechSynthesisVoice => ({
  voiceURI: id, name: id, lang, localService, default: false,
});

let browser: Synth;

function callbacks() {
  return { rate: 1.15, onLineStart: vi.fn(), onLineEnd: vi.fn(), onDone: vi.fn(), onUnavailable: vi.fn() };
}

beforeEach(() => {
  vi.useFakeTimers();
  browser = new Synth();
  vi.stubGlobal('window', { speechSynthesis: browser, SpeechSynthesisUtterance: Utterance });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('practice voices', () => {
  it('notifies when the voice catalog loads, and prefers distinct local English voices', () => {
    const changed = vi.fn();
    const unwatch = watchPracticeVoices(changed);
    expect(changed).toHaveBeenCalledExactlyOnceWith([]);
    const a = voice('A', true), b = voice('B', true), c = voice('C', true), remote = voice('R', false);
    browser.voices = [remote, voice('J', true, 'ja-JP'), a, b, a, c];
    browser.dispatchEvent(new Event('voiceschanged'));
    expect(changed).toHaveBeenLastCalledWith([a, b, c, remote]);
    expect(practiceVoices()).toEqual([a, b, c, remote]);
    unwatch();
    browser.dispatchEvent(new Event('voiceschanged'));
    expect(changed).toHaveBeenCalledTimes(2);

    playPractice(['r1-1', 'r1-2', 'r1-4'], callbacks());
    for (let index = 0; index < 3; index++) {
      browser.spoken[index].onend?.();
      vi.advanceTimersByTime(400);
    }
    expect(browser.spoken.map((utterance) => utterance.voice?.voiceURI)).toEqual(['A', 'B', 'C']);
  });

  it('uses one utterance per line and starts the next 400ms after a line ends', () => {
    browser.voices = [voice('A', true)];
    const events = callbacks();
    playPractice(['r1-1', 'r1-2'], events);
    expect(browser.spoken).toHaveLength(1);
    expect(events.onLineStart).not.toHaveBeenCalled();
    browser.spoken[0].onstart?.();
    expect(events.onLineStart).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'r1-1' }));
    browser.spoken[0].onend?.();
    expect(events.onLineEnd).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'r1-1' }));
    vi.advanceTimersByTime(399);
    expect(browser.spoken).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(browser.spoken).toHaveLength(2);
    browser.spoken[1].onstart?.();
    browser.spoken[1].onend?.();
    vi.runAllTimers();
    expect(events.onLineStart.mock.calls.map(([line]) => line.id)).toEqual(['r1-1', 'r1-2']);
    expect(events.onLineEnd.mock.calls.map(([line]) => line.id)).toEqual(['r1-1', 'r1-2']);
    expect(events.onDone).toHaveBeenCalledOnce();
  });

  it('pauses native speech and prevents the next line until a paused boundary is resumed', () => {
    browser.voices = [voice('A', true)];
    const events = callbacks();
    let player: PracticePlayback;
    events.onLineEnd.mockImplementationOnce(() => player.pause());
    player = playPractice(['r1-1', 'r1-2'], events);
    browser.spoken[0].onstart?.();
    player.pause();
    expect(browser.pause).toHaveBeenCalledOnce();
    player.resume();
    expect(browser.resume).toHaveBeenCalledOnce();
    browser.spoken[0].onend?.();
    vi.advanceTimersByTime(2_000);
    expect(browser.spoken).toHaveLength(1);
    player.setSlower(true);
    player.resume();
    vi.advanceTimersByTime(400);
    expect(browser.spoken.map((utterance) => utterance.pitch)).toEqual([1, 1.15]);
    expect(browser.spoken.map((utterance) => utterance.rate)).toEqual([1.15, 1]);
    player.stop();
    expect(browser.cancel).toHaveBeenCalledOnce();
    browser.spoken[1].onend?.();
    vi.runAllTimers();
    expect(events.onLineEnd).toHaveBeenCalledOnce();
    expect(events.onDone).not.toHaveBeenCalled();
  });

  it('plays timed text when voices are unavailable and preserves a paused interval', () => {
    const events = callbacks();
    const player = playPractice(['r1-1', 'r1-2'], events);
    expect(events.onUnavailable).toHaveBeenCalledOnce();
    expect(events.onLineStart).toHaveBeenCalledOnce();
    expect(browser.speak).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    player.pause();
    vi.advanceTimersByTime(60_000);
    expect(events.onLineEnd).not.toHaveBeenCalled();
    player.resume();
    vi.runAllTimers();
    expect(events.onLineStart.mock.calls.map(([line]) => line.id)).toEqual(['r1-1', 'r1-2']);
    expect(events.onLineEnd.mock.calls.map(([line]) => line.id)).toEqual(['r1-1', 'r1-2']);
    expect(events.onDone).toHaveBeenCalledOnce();
    expect(events.onUnavailable).toHaveBeenCalledOnce();
  });

  it('uses only a local voice for a personalized line and allows a fictional default remotely', () => {
    browser.voices = [voice('remote', false)];
    const unavailable = callbacks();
    playPractice(['r1-5'], { ...unavailable, name: 'Local Listener' });
    expect(unavailable.onUnavailable).toHaveBeenCalledOnce();
    expect(unavailable.onLineStart).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining('Local Listener') }));
    expect(browser.speak).not.toHaveBeenCalled();
    vi.runAllTimers();

    playPractice(['r1-5'], callbacks());
    expect(browser.spoken[0].text).toContain('Sam');
    expect(browser.spoken[0].voice?.localService).toBe(false);
    browser.spoken[0].onend?.();
    vi.runAllTimers();

    browser.voices.push(voice('local', true));
    playPractice(['r1-5'], { ...callbacks(), name: 'Local Listener' });
    expect(browser.spoken[1].text).toContain('Local Listener');
    expect(browser.spoken[1].voice?.localService).toBe(true);
  });


  it('voices everyday lines and keeps the chosen adaptive script away from remote voices', () => {
    browser.voices = [voice('remote', false)];
    const regular = callbacks();
    playPractice(['e1-1'], regular);
    expect(browser.spoken[0].text).toContain('Priya');
    browser.spoken[0].onend?.();
    vi.runAllTimers();

    const adaptive = callbacks();
    playPractice(['e3b-1'], adaptive);
    expect(adaptive.onUnavailable).toHaveBeenCalledOnce();
    expect(adaptive.onLineStart).toHaveBeenCalledWith(expect.objectContaining({ speaker: 'leo' }));
    expect(browser.speak).toHaveBeenCalledOnce();
    vi.runAllTimers();

    browser.voices.push(voice('local', true));
    playPractice(['e3b-1'], callbacks());
    expect(browser.spoken[1].voice?.localService).toBe(true);
  });

  it('allows only bundled line IDs to reach the synthesizer', () => {
    browser.voices = [voice('A', true)];
    expect(() => playPractice(['r1-1', 'user or model text'], callbacks())).toThrow(RangeError);
    expect(browser.speak).not.toHaveBeenCalled();
  });
});
