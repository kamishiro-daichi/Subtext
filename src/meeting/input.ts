import { playDemo, type DemoPlayback } from '../demo';
import type { Language } from '../rules';
import { startLocalSpeech, type SpeechError } from '../speech';
import { watchInputActivity } from './input-activity';

type InputState = 'listening' | 'paused' | 'stopped';

interface InputOptions {
  mode: 'meeting' | 'demo';
  lang: Language;
  onFinal(text: string, uncertain?: boolean): void;
  onNoMatch?(): void;
  onCaption(text: string): void;
  onState(state: InputState): void;
  onError(error: SpeechError): void;
  onDemoEnd(): void;
  onGap(gap: { from: number; to: number }): void;
}

/** Connects the local recognizer or the fictional script to the live controls. */
export function createMeetingInput(options: InputOptions) {
  const activity = options.mode === 'meeting' ? watchInputActivity(options.onGap) : undefined;
  let state: InputState = 'paused';
  let microphone: AbortController | undefined;
  let playback: DemoPlayback | undefined;

  function change(next: InputState): void {
    state = next;
    if (next !== 'listening') options.onCaption('');
    options.onState(next);
  }

  function resume(): void {
    if (state !== 'paused') return;
    change('listening');
    if (options.mode === 'demo') {
      if (playback) playback.resume();
      else playback = playDemo(options.lang, (text) => {
        options.onCaption(text);
        options.onFinal(text);
      }, () => {
        change('stopped');
        options.onDemoEnd();
      });
      return;
    }

    activity?.start();
    microphone = new AbortController();
    void startLocalSpeech(options.lang, {
      signal: microphone.signal,
      onFinal: options.onFinal,
      onNoMatch: options.onNoMatch,
      onInterim: options.onCaption,
      onRecognitionStart: () => activity?.recognitionStarted(),
      onRecognitionEnd: () => activity?.recognitionEnded(),
      onError: (error) => {
        activity?.recognitionFailed();
        change('stopped');
        options.onError(error);
      },
    });
  }

  function pause(): void {
    if (state !== 'listening') return;
    activity?.pause();
    microphone?.abort();
    playback?.pause();
    change('paused');
  }

  return {
    start: resume,
    togglePause() {
      if (state === 'listening') pause();
      else resume();
    },
    stop() {
      activity?.stop();
      microphone?.abort();
      playback?.stop();
      change('stopped');
    },
  };
}
