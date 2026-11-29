import { practiceSource } from './script';

export interface PracticeSpokenLine {
  readonly id: string;
  readonly speaker: string;
  readonly text: string;
}

interface PracticeVoiceOptions {
  readonly rate: number;
  readonly name?: string;
  readonly slower?: boolean;
  onLineStart(line: PracticeSpokenLine): void;
  onLineEnd(line: PracticeSpokenLine): void;
  onDone(): void;
  onUnavailable?(): void;
}

export interface PracticePlayback {
  pause(): void;
  resume(): void;
  stop(): void;
  setSlower(slower: boolean): void;
}

const linePauseMs = 400;
const defaultName = 'Sam';

function synthesis(): SpeechSynthesis | undefined {
  if (typeof window === 'undefined' || typeof window.SpeechSynthesisUtterance !== 'function') return undefined;
  return window.speechSynthesis;
}

/** Browser voices for the practice language, with local voices first. */
export function practiceVoices(): readonly SpeechSynthesisVoice[] {
  try {
    const voices = synthesis()?.getVoices() ?? [];
    const english = voices.filter((voice) => /^en(?:[-_]|$)/iu.test(voice.lang));
    const preferred = [...english.filter((voice) => voice.localService), ...english.filter((voice) => !voice.localService)];
    const distinct = new Map<string, SpeechSynthesisVoice>();
    for (const voice of preferred) if (!distinct.has(voice.voiceURI)) distinct.set(voice.voiceURI, voice);
    return [...distinct.values()];
  } catch {
    return [];
  }
}

/** Observe catalogs populated after startup, including on Chrome. */
export function watchPracticeVoices(onChange: (voices: readonly SpeechSynthesisVoice[]) => void): () => void {
  const browser = synthesis();
  const refresh = () => onChange(practiceVoices());
  browser?.addEventListener('voiceschanged', refresh);
  refresh();
  return () => browser?.removeEventListener('voiceschanged', refresh);
}

export function practiceName(name?: string): string {
  return name?.trim().replace(/\s+/gu, ' ').slice(0, 60) || defaultName;
}

interface ScheduledStage {
  run(): void;
  remaining: number;
  startedAt: number;
  handle?: ReturnType<typeof setTimeout>;
}

/** Call directly from the round's user gesture. Only bundled practice lines can be spoken. */
export function playPractice(lineIds: readonly string[], options: PracticeVoiceOptions): PracticePlayback {
  const name = practiceName(options.name);
  let requiresLocalVoice = false;
  const plan = lineIds.map((id) => {
    const source = practiceSource(id);
    if (!source) throw new RangeError('Practice playback requires bundled line IDs.');
    const { line, character, adaptive } = source;
    requiresLocalVoice ||= adaptive || (name !== defaultName && line.text.includes('{name}'));
    const spoken: PracticeSpokenLine = { id, speaker: line.speaker, text: line.text.replaceAll('{name}', () => name) };
    return { spoken, character };
  });
  const browser = synthesis();
  const voices = practiceVoices();
  const local = voices.filter((voice) => voice.localService);
  // A personal name and the adaptive choice of a round stay on the device.
  const usable = (local.length ? local : requiresLocalVoice ? [] : voices).slice(0, 3);
  let silent = !browser || !usable.length;
  let announcedFallback = false;
  let slower = options.slower === true;
  let position = 0;
  let paused = false;
  let stopped = false;
  let current: SpeechSynthesisUtterance | undefined;
  let scheduled: ScheduledStage | undefined;

  function notifyFallback(): void {
    if (announcedFallback) return;
    announcedFallback = true;
    options.onUnavailable?.();
  }

  function arm(stage: ScheduledStage): void {
    if (stopped || paused) return;
    stage.startedAt = Date.now();
    stage.handle = setTimeout(() => {
      if (scheduled !== stage || paused || stopped) return;
      scheduled = undefined;
      stage.run();
    }, stage.remaining);
  }

  function schedule(run: () => void, delay: number): void {
    if (stopped) return;
    scheduled = { run, remaining: delay, startedAt: 0 };
    arm(scheduled);
  }

  function rate(): number {
    const base = Number.isFinite(options.rate) ? options.rate : 1;
    return Math.max(0.1, Math.round((base - (slower ? 0.15 : 0)) * 100) / 100);
  }

  function next(): void {
    if (stopped || paused) return;
    const step = plan[position++];
    if (!step) {
      stopped = true;
      options.onDone();
      return;
    }
    const { spoken: line, character } = step;
    let started = false;
    let finished = false;
    function begin(): void {
      if (stopped || finished || started) return;
      started = true;
      options.onLineStart(line);
    }
    function end(): void {
      if (stopped || finished) return;
      begin();
      if (stopped) return;
      finished = true;
      current = undefined;
      options.onLineEnd(line);
      schedule(next, position < plan.length ? linePauseMs : 0);
    }
    function timed(): void {
      if (stopped || finished) return;
      current = undefined;
      silent = true;
      notifyFallback();
      begin();
      const words = line.text.trim().split(/\s+/u).length;
      const duration = Math.max(1_200, Math.min(14_900, Math.round(words * 400 / rate())));
      schedule(end, duration);
    }
    if (silent || !browser) {
      timed();
      return;
    }

    const voice = usable[character.voice % usable.length];
    try {
      const utterance = new window.SpeechSynthesisUtterance(line.text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.pitch = usable.length === 3 ? 1 : character.pitch;
      utterance.rate = rate();
      utterance.onstart = () => { if (current === utterance) begin(); };
      utterance.onend = () => { if (current === utterance) end(); };
      utterance.onerror = () => { if (current === utterance) timed(); };
      current = utterance;
      browser.speak(utterance);
    } catch {
      timed();
    }
  }

  next();
  return {
    pause() {
      if (stopped || paused) return;
      paused = true;
      if (current) browser?.pause();
      if (scheduled?.handle !== undefined) {
        clearTimeout(scheduled.handle);
        scheduled.handle = undefined;
        scheduled.remaining = Math.max(0, scheduled.remaining - (Date.now() - scheduled.startedAt));
      }
    },
    resume() {
      if (stopped || !paused) return;
      paused = false;
      if (current) browser?.resume();
      if (scheduled) arm(scheduled);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearTimeout(scheduled?.handle);
      scheduled = undefined;
      if (current) {
        current = undefined;
        browser?.cancel();
      }
    },
    setSlower(value) {
      slower = value;
    },
  };
}
