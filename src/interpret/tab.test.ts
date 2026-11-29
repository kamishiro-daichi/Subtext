import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startInterpreterSpeech } from './speech';
import { shareTabAudio } from './tab';

class Recognition {
  static current: Recognition;
  static available = vi.fn(async () => 'available');
  processLocally = false;
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onresult: ((event: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  start = vi.fn();
  abort = vi.fn();
  constructor() { Recognition.current = this; }
}

function fakeTrack(kind: 'audio' | 'video') {
  const target = new EventTarget();
  const track = Object.assign(target, { kind, readyState: 'live', stop: vi.fn(() => { track.readyState = 'ended'; }) });
  return track as unknown as MediaStreamTrack & { stop: ReturnType<typeof vi.fn> };
}

const callbacks = () => ({ onFinal: vi.fn(), onInterim: vi.fn(), onError: vi.fn() });

beforeEach(() => { vi.stubGlobal('window', { SpeechRecognition: Recognition }); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('listening to a shared tab', () => {
  it('gives the tab sound to on-device recognition, not the microphone', async () => {
    const tab = fakeTrack('audio');
    const heard = callbacks();
    const session = await startInterpreterSpeech('en', 'device', heard, tab);
    expect(Recognition.current.processLocally).toBe(true);
    expect(Recognition.current.start).toHaveBeenCalledWith(tab);
    Recognition.current.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'see you at 3 pm' } }] });
    expect(heard.onFinal).toHaveBeenCalledWith('see you at 3 pm');
    session?.stop();
    expect(tab.stop).toHaveBeenCalled();
  });

  it('stops and says why when the user ends the sharing', async () => {
    const tab = fakeTrack('audio');
    const heard = callbacks();
    await startInterpreterSpeech('en', 'device', heard, tab);
    tab.dispatchEvent(new Event('ended'));
    expect(Recognition.current.abort).toHaveBeenCalled();
    expect(heard.onError).toHaveBeenCalledWith('audio', 'tab-ended');
  });

  it('never hands a tab to the browser speech service', async () => {
    const tab = fakeTrack('audio');
    await startInterpreterSpeech('en', 'cloud', callbacks(), tab);
    expect(Recognition.current.start).toHaveBeenCalledWith();
    expect(Recognition.current.processLocally).toBe(false);
  });
});

describe('choosing the tab', () => {
  const share = (tracks: MediaStreamTrack[]) => vi.stubGlobal('navigator', { mediaDevices: { getDisplayMedia: vi.fn(async () => ({
    getVideoTracks: () => tracks.filter((track) => track.kind === 'video'), getAudioTracks: () => tracks.filter((track) => track.kind === 'audio'),
  })) } });

  it('keeps the sound and drops the picture at once', async () => {
    const picture = fakeTrack('video');
    const sound = fakeTrack('audio');
    share([picture, sound]);
    expect(await shareTabAudio()).toEqual({ track: sound });
    expect(picture.stop).toHaveBeenCalled();
    expect(sound.stop).not.toHaveBeenCalled();
  });

  it('reports a tab shared without sound, and a cancelled picker', async () => {
    share([fakeTrack('video')]);
    expect(await shareTabAudio()).toEqual({ failed: 'silent' });
    vi.stubGlobal('navigator', { mediaDevices: { getDisplayMedia: vi.fn(async () => { throw new DOMException('no', 'NotAllowedError'); }) } });
    expect(await shareTabAudio()).toEqual({ failed: 'denied' });
  });
});
