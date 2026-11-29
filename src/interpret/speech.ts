import type { Language } from '../rules';
import { speechAvailability, startLocalSpeech, type SpeechError, type SpeechSession } from '../speech';

/**
 * Speech for the interpreter (AGENTS rule 20). On a device with on-device recognition it uses that and nothing
 * leaves the device. Elsewhere (phones) the browser's own recognition service is used, which sends the audio to
 * the browser vendor; the caller must have the user's agreement for this conversation before choosing 'cloud'.
 */
export type SpeechRoute = 'device' | 'cloud' | 'none';

interface CloudRecognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0?: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
  abort(): void;
}

function cloudConstructor(): (new () => CloudRecognizer) | undefined {
  if (typeof window === 'undefined') return undefined;
  const browser = window as Window & { SpeechRecognition?: new () => CloudRecognizer; webkitSpeechRecognition?: new () => CloudRecognizer };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

export async function speechRoute(lang: Language): Promise<SpeechRoute> {
  if (await speechAvailability(lang) === 'available') return 'device';
  // Brave exposes the constructor but ships without a speech service, so every run fails.
  if ('brave' in navigator) return 'none';
  return cloudConstructor() ? 'cloud' : 'none';
}

export interface InterpreterSpeechCallbacks {
  onFinal(text: string): void;
  onInterim(text: string): void;
  /** `code` is the browser's own error name, shown so a failure on a real device can be told apart. */
  onError(error: SpeechError, code?: string): void;
}

function startCloudSpeech(lang: Language, callbacks: InterpreterSpeechCallbacks): SpeechSession | null {
  const Recognizer = cloudConstructor();
  if (!Recognizer) return null;
  let active = true;
  let restart: ReturnType<typeof setTimeout> | undefined;
  let recognizer: CloudRecognizer | undefined;
  const stop = () => {
    active = false;
    clearTimeout(restart);
    if (recognizer) { recognizer.onresult = recognizer.onend = recognizer.onerror = null; }
    try { recognizer?.abort(); } catch { /* already ended */ }
  };
  const fail = (error: SpeechError, code: string) => { stop(); callbacks.onError(error, code); };
  // A run that ends in an error before hearing anything is retried a few times: phones drop the first
  // run while the microphone prompt is open, and the speech service fails now and then.
  let failures = 0;
  const begin = () => {
    if (!active) return;
    recognizer = new Recognizer();
    recognizer.lang = lang === 'ja' ? 'ja-JP' : 'en-US';
    recognizer.continuous = true;
    recognizer.interimResults = true;
    let done = 0;
    recognizer.onresult = ({ resultIndex, results }) => {
      failures = 0;
      const interim: string[] = [];
      for (let index = Math.max(resultIndex, done); index < results.length; index++) {
        const text = results[index]?.[0]?.transcript.trim() ?? '';
        if (results[index]?.isFinal) {
          done = index + 1;
          if (/[\p{L}\p{N}]/u.test(text)) callbacks.onFinal(text);
        } else if (text) interim.push(text);
      }
      callbacks.onInterim(interim.join(' '));
    };
    recognizer.onerror = ({ error }) => {
      if (!active || error === 'no-speech' || error === 'aborted') return;
      if (error === 'not-allowed' || error === 'service-not-allowed') fail('permission', error);
      else if (error === 'audio-capture') fail('audio', error);
      else if (++failures > 4) fail(error === 'network' ? 'unavailable' : 'unexpected', error);
    };
    // Phones end a recognition run after each pause; keep listening until the user ends the conversation.
    recognizer.onend = () => { if (active) { callbacks.onInterim(''); restart = setTimeout(begin, failures ? 800 : 200); } };
    try { recognizer.start(); } catch (error) {
      if (++failures > 4) fail('unexpected', error instanceof Error ? error.name : 'start');
      else restart = setTimeout(begin, 800);
    }
  };
  begin();
  return active ? { stop } : null;
}

/**
 * `tab` is the sound of a shared browser tab, heard instead of the microphone. It is only ever recognised on the
 * device, and it is released when listening stops, so the browser's sharing bar goes away with the conversation.
 */
export async function startInterpreterSpeech(lang: Language, route: Exclude<SpeechRoute, 'none'>,
  callbacks: InterpreterSpeechCallbacks, tab?: MediaStreamTrack): Promise<SpeechSession | null> {
  if (route === 'cloud') return startCloudSpeech(lang, callbacks);
  const local = { onFinal: (text: string) => callbacks.onFinal(text), onInterim: callbacks.onInterim, onError: (error: SpeechError) => callbacks.onError(error, `device-${error}`) };
  if (!tab) return startLocalSpeech(lang, local);
  if (tab.readyState === 'ended') { callbacks.onError('audio', 'tab-ended'); return null; }
  const session = await startLocalSpeech(lang, { ...local, track: tab });
  if (!session) { tab.stop(); return null; }
  // The user pressed the browser's "Stop sharing", or closed the tab that was shared.
  const ended = () => { session.stop(); callbacks.onError('audio', 'tab-ended'); };
  tab.addEventListener('ended', ended, { once: true });
  return { stop() { tab.removeEventListener('ended', ended); session.stop(); tab.stop(); } };
}
