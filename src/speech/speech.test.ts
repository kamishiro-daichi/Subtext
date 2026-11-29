import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installSpeech, speechAvailability, startLocalSpeech } from './index';

type Result = { isFinal: boolean; 0: { transcript: string } };

class Recognition {
  static current: Recognition;
  static available = vi.fn<(options: { langs: string[]; processLocally: true }) => Promise<string>>();
  static install = vi.fn<(options: { langs: string[]; processLocally: true }) => Promise<boolean>>();
  processLocally = false;
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onresult: ((event: { resultIndex: number; results: Result[] }) => void) | null = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  start = vi.fn(() => { expect(this.processLocally).toBe(true); });
  abort = vi.fn();

  constructor() {
    Recognition.current = this;
  }
}

function result(transcript: string, isFinal: boolean): Result {
  return { isFinal, 0: { transcript } };
}

beforeEach(() => {
  Recognition.available.mockReset().mockResolvedValue('available');
  Recognition.install.mockReset().mockResolvedValue(true);
  vi.stubGlobal('window', { SpeechRecognition: Recognition });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('on-device speech', () => {
  it('requires the current availability API and processLocally before starting', async () => {
    const start = vi.fn();
    class ServerOnly {
      static available = Recognition.available;
      start = start;
    }
    vi.stubGlobal('window', { SpeechRecognition: ServerOnly });
    expect(await speechAvailability('en')).toBe('unsupported');
    const onError = vi.fn();
    expect(await startLocalSpeech('en', { onError, onFinal: vi.fn() })).toBeNull();
    expect(onError).toHaveBeenCalledWith('unavailable');
    expect(start).not.toHaveBeenCalled();

    vi.stubGlobal('window', { SpeechRecognition: Recognition });
    Recognition.available.mockResolvedValue('downloadable');
    expect(await speechAvailability('ja')).toBe('downloadable');
    expect(await startLocalSpeech('ja', { onError, onFinal: vi.fn() })).toBeNull();
    expect(Recognition.current.start).not.toHaveBeenCalled();
  });

  it('installs and probes with the selected local language pack', async () => {
    expect(await installSpeech('ja')).toBe(true);
    expect(Recognition.install).toHaveBeenCalledWith({ langs: ['ja-JP'], processLocally: true });
    expect(await speechAvailability('en')).toBe('available');
    expect(Recognition.available).toHaveBeenCalledWith({ langs: ['en-US'], processLocally: true });
  });

  it('forwards only new final results', async () => {
    const onFinal = vi.fn();
    const session = await startLocalSpeech('en', { onError: vi.fn(), onFinal });
    const mic = Recognition.current;
    expect(mic.start).toHaveBeenCalledOnce();
    mic.onresult?.({ resultIndex: 0, results: [result(' we ', false)] });
    expect(onFinal).not.toHaveBeenCalled();
    mic.onresult?.({ resultIndex: 0, results: [result(' we agreed ', true), result(' by ', false)] });
    mic.onresult?.({ resultIndex: 0, results: [result(' we agreed ', true), result(' by tomorrow ', true)] });
    expect(onFinal.mock.calls).toEqual([['we agreed'], ['by tomorrow']]);
    session?.stop();
    expect(mic.abort).toHaveBeenCalledOnce();
    expect(mic.onresult).toBeNull();
  });

  it('sends current partial text only to the caption and clears it on a final, end and stop', async () => {
    const onFinal = vi.fn();
    const onInterim = vi.fn();
    const onRecognitionStart = vi.fn();
    const onRecognitionEnd = vi.fn();
    const session = await startLocalSpeech('en', { onError: vi.fn(), onFinal, onInterim, onRecognitionStart, onRecognitionEnd });
    const mic = Recognition.current;
    expect(mic.interimResults).toBe(true);
    mic.onstart?.();
    expect(onRecognitionStart).toHaveBeenCalledOnce();
    mic.onresult?.({ resultIndex: 0, results: [result('the plan', false), result('is ready', false)] });
    expect(onInterim).toHaveBeenLastCalledWith('the plan is ready');
    expect(onFinal).not.toHaveBeenCalled();
    mic.onresult?.({ resultIndex: 0, results: [result('The revised plan is ready.', true)] });
    expect(onFinal).toHaveBeenCalledExactlyOnceWith('The revised plan is ready.');
    expect(onInterim).toHaveBeenLastCalledWith('');
    mic.onresult?.({ resultIndex: 1, results: [result('The revised plan is ready.', true), result('a new', false)] });
    expect(onInterim).toHaveBeenLastCalledWith('a new');
    mic.onend?.();
    expect(onRecognitionEnd).toHaveBeenCalledOnce();
    expect(onInterim).toHaveBeenLastCalledWith('');
    session?.stop();
    expect(mic.onstart).toBeNull();
    expect(mic.onresult).toBeNull();
    expect(mic.abort).toHaveBeenCalledOnce();
  });

  it('checks availability again at restart and stops when the pack is unavailable', async () => {
    vi.useFakeTimers();
    const onError = vi.fn();
    await startLocalSpeech('ja', { onError, onFinal: vi.fn() });
    const mic = Recognition.current;
    Recognition.available.mockResolvedValue('unavailable');
    mic.onend?.();
    await vi.advanceTimersByTimeAsync(250);
    expect(Recognition.available).toHaveBeenCalledTimes(2);
    expect(mic.start).toHaveBeenCalledOnce();
    expect(mic.abort).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledExactlyOnceWith('unavailable');
  });

  it('cannot start after the caller cancels while availability is pending', async () => {
    const signal = new AbortController();
    let resolve!: (value: string) => void;
    Recognition.available.mockImplementation(() => new Promise((available) => { resolve = available; }));
    const pending = startLocalSpeech('en', { onError: vi.fn(), onFinal: vi.fn(), signal: signal.signal });
    signal.abort();
    resolve('available');
    expect(await pending).toBeNull();
  });
});
