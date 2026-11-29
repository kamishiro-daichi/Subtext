import type { ListenerSnapshot } from '../model/snapshots';
import type { Dimension } from '../model/loads';
import type { ListenerObservation, ListenerPosterior } from '../model/listener';
import type { ListenerStatementAction, StatementDirection } from '../model/statements';
import type { ConversationMemory } from '../model/memory';
import type { WordLevel } from '../dict';
import type { PinKind } from '../rules';

export const TWIN_FEATURES = [
  'number', 'name', 'deadline', 'condition', 'correction', 'unknown_word', 'long_sentence', 'question_to_me',
] as const;

export type TwinFeature = (typeof TWIN_FEATURES)[number];
export type WordState = 'unknown' | 'learning' | 'known';
export type WordSource = 'word_check' | 'hint' | 'word_book' | 'user' | 'probably_known' | 'practice';
export type FeatureFeedback = 'confirmed' | 'suppressed' | null;
export type StatementAction = 'confirm' | 'suppress' | 'forget';

export interface TwinFeatureState {
  exposures: number;
  misses: number;
  events: number;
  prior: boolean;
  feedback: FeatureFeedback;
}

export interface TwinWord {
  state?: WordState;
  source?: WordSource;
  seenSessions: number[];
}

export interface TwinTotals {
  lines: number;
  misses: number;
  asks: number;
  flaggedLines: number;
  askedLines: number;
  flaggedAsked: number;
}

export interface TwinState {
  memories: ConversationMemory[];
  enabled: boolean;
  paused: boolean;
  wordLevel: 0 | WordLevel | null;
  listener: ListenerPosterior;
  snapshots: ListenerSnapshot[];
  features: Record<TwinFeature, TwinFeatureState>;
  words: Partial<Record<string, TwinWord>>;
  totals: TwinTotals;
  removed: Partial<Record<PinKind, number>>;
}

/** Disposable features of a final line. The twin never stores the line or this object. */
export interface TwinLine {
  at: number;
  features: readonly TwinFeature[];
  termIds: readonly string[];
}

export interface TwinAskLine extends TwinLine {
  flagged: boolean;
  firstAsk: boolean;
}

export interface WordCheckAnswer {
  id: string;
  level: WordLevel;
  known: boolean;
}

export type ListenerEvent =
  | { type: 'listener-conversation'; at: number }
  | { type: 'listener-snapshot'; at: number }
  | { type: 'listener-observation'; observation: ListenerObservation }
  | { type: 'listener-statement'; dimension: Dimension; direction: StatementDirection; action: ListenerStatementAction };

export type TwinEvent = ListenerEvent
  | { type: 'memory'; memory: ConversationMemory }
  | { type: 'memory-edit'; id: string; title: string; note: string }
  | { type: 'memory-remove'; id: string }
  | { type: 'heard'; line: TwinLine; sessionStartedAt: number; flagged?: boolean }
  | { type: 'rewind'; at: number; lines: readonly TwinAskLine[] }
  | { type: 'opened'; line: TwinAskLine }
  | { type: 'hint'; termId: string; stage: 'opened' | 'second' | 'meaning' }
  | { type: 'word-book'; termId: string }
  | { type: 'remove' | 'restore'; kind: PinKind }
  | { type: 'calibrate'; words: readonly WordCheckAnswer[]; priorFeatures: readonly TwinFeature[] }
  | { type: 'word-correction'; termId: string; state: WordState }
  | { type: 'statement'; feature: TwinFeature; action: StatementAction }
  | { type: 'settings'; enabled?: boolean; paused?: boolean }
  | { type: 'practice-result'; line: TwinLine; sessionStartedAt: number; outcome: 'caught' | 'missed'; captions?: boolean; exposed?: boolean };
