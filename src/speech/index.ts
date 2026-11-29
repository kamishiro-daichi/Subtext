import type { Language } from '../rules';

export type SpeechAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'unsupported';
export type SpeechError = 'permission' | 'audio' | 'unavailable' | 'unexpected';

interface AvailabilityOptions {
  langs: string[];
  processLocally: true;
}

// Treat a low-confidence recognition as grounds to ask about the slot, not to propose its value.
const MIN_REPAIR_CONFIDENCE = 0.6;

interface RecognitionResult {
  isFinal: boolean;
  0?: { transcript: string; confidence?: number };
}

interface Recognizer {
  processLocally?: boolean;
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null;
  onnomatch?: (() => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(track?: MediaStreamTrack): void;
  abort(): void;
}

interface SpeechConstructor {
  new (): Recognizer;
  available?(options: AvailabilityOptions): Promise<string>;
  install?(options: AvailabilityOptions): Promise<boolean>;
}

interface SpeechCallbacks {
  onFinal: (text: string, uncertain?: boolean) => void;
  onNoMatch?: () => void;
  onInterim?: (text: string) => void;
  onRecognitionStart?: () => void;
  onRecognitionEnd?: () => void;
  onError: (error: SpeechError) => void;
  signal?: AbortSignal;
  /** Listen to this sound (a shared tab) instead of the microphone. */
  track?: MediaStreamTrack;
}

export interface SpeechSession {
  stop(): void;
}

function speechConstructor(): SpeechConstructor | undefined {
  if (typeof window === 'undefined') return undefined;
  const browser = window as Window & {
    SpeechRecognition?: SpeechConstructor;
    webkitSpeechRecognition?: SpeechConstructor;
  };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

function options(lang: Language): AvailabilityOptions {
  return { langs: [lang === 'ja' ? 'ja-JP' : 'en-US'], processLocally: true };
}

async function availability(api: SpeechConstructor, lang: Language): Promise<SpeechAvailability> {
  if (typeof api.available !== 'function') return 'unsupported';
  try {
    const status = await api.available(options(lang));
    if (status === 'available' || status === 'downloadable' || status === 'downloading') return status;
  } catch {
    return 'unavailable';
  }
  return 'unavailable';
}

function localRecognizer(api: SpeechConstructor): Recognizer | undefined {
  try {
    const recognizer = new api();
    if ('processLocally' in recognizer) {
      recognizer.processLocally = true;
      if (recognizer.processLocally === true) return recognizer;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export async function speechAvailability(lang: Language): Promise<SpeechAvailability> {
  const api = speechConstructor();
  if (!api || typeof api.available !== 'function' || !localRecognizer(api)) return 'unsupported';
  return availability(api, lang);
}

// Invoke directly from the language pack button so the browser sees its user gesture.
export async function installSpeech(lang: Language): Promise<boolean> {
  const api = speechConstructor();
  if (!api || typeof api.available !== 'function' || typeof api.install !== 'function' || !localRecognizer(api)) {
    return false;
  }
  try {
    return await api.install(options(lang));
  } catch {
    return false;
  }
}

function errorKind(error: string): SpeechError {
  if (['not-allowed', 'service-not-allowed', 'NotAllowedError', 'SecurityError'].includes(error)) return 'permission';
  if (['audio-capture', 'NotFoundError', 'NotReadableError'].includes(error)) return 'audio';
  if (['language-not-supported', 'network'].includes(error)) return 'unavailable';
  return 'unexpected';
}

export async function startLocalSpeech(lang: Language, callbacks: SpeechCallbacks): Promise<SpeechSession | null> {
  const api = speechConstructor();
  if (callbacks.signal?.aborted) return null;
  if (!api || (await availability(api, lang)) !== 'available') {
    if (!callbacks.signal?.aborted) callbacks.onError('unavailable');
    return null;
  }
  if (callbacks.signal?.aborted) return null;
  const recognizer = localRecognizer(api);
  if (!recognizer) {
    callbacks.onError('unavailable');
    return null;
  }

  recognizer.lang = options(lang).langs[0] ?? lang;
  recognizer.continuous = true;
  recognizer.interimResults = Boolean(callbacks.onInterim);
  recognizer.maxAlternatives = 1;

  let active = true;
  let restart: ReturnType<typeof setTimeout> | undefined;
  let finalizedThrough = 0;
  const stop = () => {
    if (!active) return;
    active = false;
    clearTimeout(restart);
    callbacks.signal?.removeEventListener('abort', stop);
    recognizer.onresult = null;
    recognizer.onnomatch = null;
    recognizer.onstart = null;
    recognizer.onend = null;
    recognizer.onerror = null;
    callbacks.onInterim?.('');
    try {
      recognizer.abort();
    } catch {
      // The recognition run may have ended before stop was clicked.
    }
  };
  const fail = (error: SpeechError) => {
    stop();
    callbacks.onRecognitionEnd?.();
    callbacks.onError(error);
  };
  const start = () => {
    if (!active) return false;
    try {
      if (recognizer.processLocally !== true) {
        fail('unavailable');
        return false;
      }
      finalizedThrough = 0;
      if (callbacks.track) recognizer.start(callbacks.track);
      else recognizer.start();
      return active;
    } catch (error) {
      fail(errorKind(error instanceof Error ? error.name : ''));
      return false;
    }
  };

  recognizer.onnomatch = () => { if (active) callbacks.onNoMatch?.(); };
  recognizer.onresult = ({ resultIndex, results }) => {
    for (let index = Math.max(resultIndex, finalizedThrough); active && index < results.length; index++) {
      const result = results[index];
      if (!result?.isFinal) continue;
      finalizedThrough = index + 1;
      const text = result[0]?.transcript.trim();
      const confidence = result[0]?.confidence;
      if (!text || !/[\p{L}\p{N}]/u.test(text)) callbacks.onNoMatch?.();
      else if (typeof confidence === 'number' && confidence < MIN_REPAIR_CONFIDENCE) callbacks.onFinal(text, true);
      else callbacks.onFinal(text);
    }
    if (active && callbacks.onInterim) {
      const interim: string[] = [];
      for (let index = finalizedThrough; index < results.length; index++) {
        const result = results[index];
        if (!result?.isFinal && result?.[0]?.transcript.trim()) interim.push(result[0].transcript.trim());
      }
      callbacks.onInterim(interim.join(' '));
    }
  };
  recognizer.onstart = () => {
    if (active) callbacks.onRecognitionStart?.();
  };
  recognizer.onerror = ({ error }) => {
    // Chrome ends the recognition cycle after silence. The onend handler may restart it.
    if (active && error !== 'no-speech') fail(errorKind(error));
  };
  recognizer.onend = () => {
    if (!active) return;
    callbacks.onInterim?.('');
    callbacks.onRecognitionEnd?.();
    if (!active) return;
    clearTimeout(restart);
    restart = setTimeout(async () => {
      if (!active) return;
      const state = await availability(api, lang);
      if (!active) return;
      if (state === 'available') start();
      else fail('unavailable');
    }, 250);
  };

  callbacks.signal?.addEventListener('abort', stop, { once: true });
  return start() ? { stop } : null;
}
