import { diagnosticDimensions } from './feedback';
import type { RowHelp } from '../ui/model-help';
import type { WordLevel } from '../dict';
import { ListenerHistory, type ListenerFrame } from '../model/history';
import { lineLoads, type Dimension, type Slot } from '../model/loads';
import type { ListenerEvent } from '../twin';
import { MeetingSession, type MeetingPin } from '../meeting';
import { extractPins, type Pin } from '../rules';
import type { PracticeCharacter, PracticeQuestion } from './script';

export type PracticeFeature = 'number' | 'name' | 'deadline' | 'condition' | 'correction' | 'unknown_word' | 'long_sentence' | 'question_to_me';
export type PracticePersona = 'you' | 'alex' | 'mika';
export interface PracticeLine {
  at: number;
  features: readonly PracticeFeature[];
  termIds: readonly string[];
}

export type PracticeTwinEvent =
  | { type: 'heard'; line: PracticeLine; sessionStartedAt: number; flagged: boolean }
  | { type: 'rewind'; at: number; lines: readonly (PracticeLine & { flagged: boolean; firstAsk: boolean })[] }
  | { type: 'practice-result'; line: PracticeLine; sessionStartedAt: number; outcome: 'caught' | 'missed'; captions: boolean; exposed: true };

export interface PracticeTwin {
  help?(line: CapturedLine, persona: PracticePersona, previous?: readonly CapturedLine[]): RowHelp;
  model?: {
    observe(observation: ListenerEvent): void | Promise<void>;
    probabilityNew(termId: string, level?: WordLevel): number;
  };
  line(text: string, pins: readonly Pin[], at: number): PracticeLine;
  event(event: PracticeTwinEvent): void | Promise<void>;
  lift(feature: PracticeFeature): number;
  advice(line: PracticeLine, persona: PracticePersona): { reasons: readonly string[]; glosses: readonly { term: string; plain: string }[] };
  tendency(dimension: Dimension): number;
  earlyGuesses(): readonly Dimension[];
  notMe(dimension: Dimension): void | Promise<void>;
  newWords(termIds: readonly string[]): readonly string[];
}

export interface PlayedLine {
  id: string;
  speaker: string;
  text: string;
}

export interface Playback {
  pause(): void;
  resume(): void;
  stop(): void;
  setSlower(value: boolean): void;
}

export type PlayPractice = (lineIds: readonly string[], options: {
  rate: number;
  name?: string;
  slower?: boolean;
  onLineStart(line: PlayedLine): void;
  onLineEnd(line: PlayedLine): void;
  onDone(): void;
  onUnavailable?(): void;
}) => Playback;

export interface CapturedLine {
  script: PlayedLine;
  pin?: MeetingPin;
  line: PracticeLine;
  flagged: boolean;
  frame: ListenerFrame;
  slots: readonly Slot[];
  pins: readonly Pin[];
  durationMs?: number;
  phrases?: readonly string[];
  help?: RowHelp;
}

export function diagnosticSlot(line: CapturedLine, question: PracticeQuestion, choice: number | null): Slot | undefined {
  if (choice === null) return undefined;
  if (choice !== question.answer) {
    const error = question.errors?.[choice];
    const dimension = error ? diagnosticDimensions[error] : undefined;
    return line.slots.find((slot) => slot.dimension === dimension);
  }
  const dimensions = new Set(question.errors?.flatMap((error) => error ? [diagnosticDimensions[error]] : []) ?? []);
  const changed = dimensions.has('changes') && line.slots.find((slot) => slot.dimension === 'changes');
  if (changed) return changed;
  const values = question.accept.numbers ?? [];
  const acceptedNumber = line.slots.find((slot) => slot.dimension === 'figures' &&
    typeof slot.value === 'number' && values.includes(slot.value));
  if (acceptedNumber) return acceptedNumber;
  for (const dimension of ['logic', 'words', 'figures', 'changes', 'pace'] as const) {
    if (!dimensions.has(dimension)) continue;
    const slot = line.slots.find((candidate) => candidate.dimension === dimension);
    if (slot) return slot;
  }
  return undefined;
}

export function createPracticeSession(name: string, twin: PracticeTwin | undefined, sessionStartedAt: number,
  characters: readonly PracticeCharacter[], keepTranscript = false,
) {
  const context = { ownName: name, registeredNames: characters.map(({ name }) => name.replace(/^Ms\. /u, '')) };
  const session = new MeetingSession('en', { ...context, mode: 'demo', keepTranscript });
  const captured: CapturedLine[] = [];
  const asked = new Set<string>();
  let pending = Promise.resolve();

  function event(update: PracticeTwinEvent): void {
    if (!twin) return;
    pending = pending.then(() => twin.event(update)).catch(() => undefined);
  }

  const model = twin?.model;
  const timeline = new ListenerHistory((observation) => {
    if (model) pending = pending.then(() => model.observe({ type: 'listener-observation', observation })).catch(() => undefined);
  });

  return {
    session, timeline,
    captured,
    event,
    ready: () => pending,
    ingest(script: PlayedLine, { listen = true, durationMs, phrases }: {
      listen?: boolean; durationMs?: number; phrases?: readonly string[];
    } = {}) {
      const previous = new Map(session.pins.map((pin) => [pin.id, pin]));
      session.ingest(script.text);
      const at = session.latest?.at ?? Date.now();
      const pins = extractPins(script.text, 'en', { ...context, now: new Date(at) });
      const pin = session.pins.findLast((candidate) => previous.get(candidate.id) !== candidate);
      const line = twin?.line(script.text, pins, at) ?? { at, features: [], termIds: [] };

      const slots = lineLoads(script.text, 'en', pins, { now: new Date(at), durationMs, phrases, probabilityNew: model?.probabilityNew });
      const frame = timeline.heard(at, slots, { silence: Boolean(model && listen) });
      const entry: CapturedLine = { script, pin, line, flagged: false, slots, frame, pins, durationMs, phrases };
      entry.help = twin?.help?.(entry, 'you');
      entry.flagged = entry.help ? entry.help.decision.level > 0 : Boolean(twin?.advice(line, 'you').reasons.length);
      captured.push(entry);
      event({ type: 'heard', line, sessionStartedAt, flagged: entry.flagged });
    },
    diagnostic(line: CapturedLine, dimensionOrSlot: Dimension | Slot, missed: boolean): void {
      const slot = typeof dimensionOrSlot === 'string'
        ? line.slots.find((candidate) => candidate.dimension === dimensionOrSlot) : dimensionOrSlot;
      if (slot) timeline.direct(line.frame, slot, 'diagnostic', missed);
    },
    closeRewind: () => timeline.closeRewind(),
    dispose: () => timeline.dispose(),
    rewind(listen = true) {
      const at = Date.now();
      if (listen && model) timeline.press(at);
      const lines = captured.filter(({ line }) => line.at >= at - 15_000).map(({ line, flagged, script }) => {
        const firstAsk = !asked.has(script.id);
        asked.add(script.id);
        return { ...line, flagged, firstAsk };
      });
      if (lines.length) event({ type: 'rewind', at, lines });
      return session.rewind();
    },
  };
}
