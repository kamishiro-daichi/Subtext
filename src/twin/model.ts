import { takeSnapshot } from '../model/snapshots';
import { createListener, startConversation, updateListener, withSetupPriors } from '../model/listener';
import type { Dimension } from '../model/loads';
import { correctListenerStatement } from '../model/statements';
import { isPracticeDetail, memoryText, type ConversationMemory } from '../model/memory';
import { lookupTermById, type WordLevel } from '../dict';
import { PIN_KINDS } from '../rules';
import { recentTwinLines } from './signals';
import { TWIN_FEATURES, type TwinAskLine, type TwinEvent, type TwinFeature, type TwinFeatureState, type TwinLine,
  type TwinState, type WordCheckAnswer, type WordSource, type WordState } from './types';

const wordLevels = [3, 2, 1] as const;

function featureState(): TwinFeatureState {
  return { exposures: 0, misses: 0, events: 0, prior: false, feedback: null };
}

function featureMap(make: (feature: TwinFeature) => TwinFeatureState): TwinState['features'] {
  return Object.fromEntries(TWIN_FEATURES.map((feature) => [feature, make(feature)])) as TwinState['features'];
}

export function createTwin(): TwinState {
  return {
    memories: [],
    enabled: true,
    paused: false,
    wordLevel: null,
    listener: createListener(),
    snapshots: [],
    features: featureMap(featureState),
    words: {},
    totals: { lines: 0, misses: 0, asks: 0, flaggedLines: 0, askedLines: 0, flaggedAsked: 0 },
    removed: {},
  };
}

const dimensionsByFeature: Record<TwinFeature, Dimension> = {
  number: 'figures', deadline: 'figures', condition: 'logic', correction: 'changes',
  unknown_word: 'words', name: 'pace', long_sentence: 'pace', question_to_me: 'pace',
};

type EvolvingTwinFields = 'listener' | 'memories' | 'snapshots';
export type StoredTwin = Omit<TwinState, EvolvingTwinFields> & Partial<Pick<TwinState, EvolvingTwinFields>>;

export function migrateTwin(twin: StoredTwin): TwinState {
  if (twin.listener && twin.memories && twin.snapshots) return twin as TwinState;
  const confirmed = TWIN_FEATURES.filter((feature) => twin.features[feature]?.feedback === 'confirmed');
  const listener = twin.listener ?? createListener(confirmed.map((feature) => dimensionsByFeature[feature]));
  return { ...twin, listener, memories: twin.memories ?? [], snapshots: twin.snapshots ?? [] };
}

function editable(twin: TwinState): TwinState {
  return {
    ...twin,
    features: featureMap((feature) => ({ ...twin.features[feature] })),
    words: { ...twin.words },
    totals: { ...twin.totals },
    removed: { ...twin.removed },
  };
}

function changeWord(twin: TwinState, id: string, state: WordState, source: WordSource): void {
  if (!lookupTermById(id)) return;
  const previous = twin.words[id];
  if (previous?.source === 'user' && source !== 'user' && source !== 'word_check') return;
  twin.words[id] = { state, source, seenSessions: previous?.seenSessions ?? [] };
}

function updateSeen(twin: TwinState, id: string, sessionStartedAt: number): void {
  if (!lookupTermById(id) || !Number.isFinite(sessionStartedAt)) return;
  const word = twin.words[id] ?? { seenSessions: [] };
  if (word.seenSessions.length >= 3 || word.seenSessions.includes(sessionStartedAt)) return;
  const seenSessions = [...word.seenSessions, sessionStartedAt];
  twin.words[id] = !word.state && seenSessions.length === 3
    ? { state: 'known', source: 'probably_known', seenSessions }
    : { ...word, seenSessions };
}

function featuresOf(line: TwinLine): TwinFeature[] {
  return TWIN_FEATURES.filter((feature) => line.features.includes(feature));
}

function exposure(twin: TwinState, line: TwinLine, sessionStartedAt: number, flagged = false): void {
  twin.totals.lines++;
  if (flagged) twin.totals.flaggedLines++;
  for (const feature of featuresOf(line)) twin.features[feature].exposures++;
  for (const id of line.termIds) updateSeen(twin, id, sessionStartedAt);
}

function miss(twin: TwinState, lines: readonly TwinLine[]): void {
  if (!lines.length) return;
  twin.totals.misses++;
  const credit = 1 / lines.length;
  const seen = new Set<TwinFeature>();
  for (const line of lines) {
    for (const feature of featuresOf(line)) {
      twin.features[feature].misses += credit;
      seen.add(feature);
    }
  }
  for (const feature of seen) twin.features[feature].events++;
}

function ask(twin: TwinState, lines: readonly TwinAskLine[]): void {
  twin.totals.asks++;
  miss(twin, lines);
  for (const line of lines) {
    if (line.firstAsk) {
      twin.totals.askedLines++;
      if (line.flagged) twin.totals.flaggedAsked++;
    }
  }
}

function validAnswers(words: readonly WordCheckAnswer[]): WordCheckAnswer[] {
  const answers = new Map<string, WordCheckAnswer>();
  for (const word of words) {
    const knownEntry = lookupTermById(word.id)?.entry;
    if (knownEntry && wordLevels.includes(word.level) && (knownEntry.level ?? word.level) === word.level) {
      answers.set(word.id, word);
    }
  }
  return [...answers.values()];
}

function highestLevel(answers: readonly WordCheckAnswer[]): 0 | WordLevel | null {
  if (!answers.length) return null;
  return wordLevels.find((level) => answers.filter((answer) => answer.known && answer.level === level).length >= 2) ?? 0;
}

export function wordLevelFromAnswers(words: readonly WordCheckAnswer[]): TwinState['wordLevel'] {
  return highestLevel(validAnswers(words));
}

function isManual(event: TwinEvent): boolean {
  return event.type === 'memory-edit' || event.type === 'memory-remove' || event.type === 'settings' || event.type === 'calibrate' ||
    event.type === 'statement' || event.type === 'listener-statement' || event.type === 'word-correction';
}

/** Applies only the explicitly declared numeric and dictionary signals. */
export function updateTwin(twin: TwinState, event: TwinEvent): TwinState {
  if ((!twin.enabled || twin.paused) && !isManual(event)) return twin;
  if (event.type === 'practice-result' && event.captions) return twin;

  if (event.type === 'listener-snapshot' || event.type === 'listener-conversation') {
    const recent = twin.snapshots ?? [];
    const snapshots = takeSnapshot(recent, twin.listener.means, event.at);
    const listener = event.type === 'listener-conversation' ? startConversation(twin.listener, event.at) : twin.listener;
    return listener === twin.listener && snapshots.length === recent.length ? twin : { ...twin, snapshots, listener };
  }
  if (event.type === 'listener-observation' || event.type === 'listener-statement') {
    const before = twin.listener;
    const listener = event.type === 'listener-observation'
      ? updateListener(before, event.observation)
      : correctListenerStatement(before, event.dimension, event.direction, event.action);
    return listener === before ? twin : { ...twin, listener };
  }

  const next = editable(twin);
  switch (event.type) {
    case 'memory': {
      const { id, startedAt, durationMs, practice, title, note, moments, lines, outside } = event.memory;
      if (!Number.isFinite(startedAt)) return twin;
      const memory: ConversationMemory = {
        id, startedAt, durationMs, practice, lines, outside,
        title: memoryText(title, 80), note: memoryText(note, 240),
        moments: moments.slice(0, 3).map(({ kind, mode, value, loads, practiceDetail }) => ({
          kind, mode, value, loads: [loads[0], loads[1], loads[2]],
          ...(practice && isPracticeDetail(practiceDetail) ? { practiceDetail } : {}),
        })),
      };
      next.memories = [memory, ...twin.memories.filter((entry) => entry.id !== id)];
      break;
    }
    case 'memory-edit':
      next.memories = (twin.memories ?? []).map((entry) => entry.id === event.id ? {
        ...entry, title: memoryText(event.title, 80), note: memoryText(event.note, 240),
      } : entry);
      break;
    case 'memory-remove':
      next.memories = (twin.memories ?? []).filter((entry) => entry.id !== event.id);
      break;
    case 'heard':
      exposure(next, event.line, event.sessionStartedAt, event.flagged);
      break;
    case 'rewind': {
      const lines = recentTwinLines(event.lines, event.at);
      if (!lines.length) return twin;
      ask(next, lines);
      break;
    }
    case 'opened':
      ask(next, [event.line]);
      break;
    case 'hint':
      changeWord(next, event.termId, event.stage === 'meaning' ? 'learning' : 'unknown', 'hint');
      break;
    case 'word-book':
      changeWord(next, event.termId, 'learning', 'word_book');
      break;
    case 'calibrate': {
      const answers = validAnswers(event.words);
      const level = highestLevel(answers);
      if (level !== null) next.wordLevel = level;
      for (const word of answers) changeWord(next, word.id, word.known ? 'known' : 'unknown', 'word_check');
      for (const feature of TWIN_FEATURES) next.features[feature].prior = event.priorFeatures.includes(feature);
      next.listener = withSetupPriors(next.listener, event.priorFeatures.map((feature) => dimensionsByFeature[feature]));
      break;
    }
    case 'word-correction':
      changeWord(next, event.termId, event.state, 'user');
      break;
    case 'remove':
    case 'restore': {
      if (!PIN_KINDS.includes(event.kind)) return twin;
      const count = (next.removed[event.kind] ?? 0) + (event.type === 'remove' ? 1 : -1);
      if (count > 0) next.removed[event.kind] = count;
      else delete next.removed[event.kind];
      break;
    }
    case 'statement': {
      if (!TWIN_FEATURES.includes(event.feature)) return twin;
      if (event.action === 'forget') next.features[event.feature] = featureState();
      else next.features[event.feature].feedback = event.action === 'confirm' ? 'confirmed' : 'suppressed';
      break;
    }
    case 'settings':
      next.enabled = event.enabled ?? next.enabled;
      next.paused = event.paused ?? next.paused;
      break;
    case 'practice-result':
      if (!event.exposed) exposure(next, event.line, event.sessionStartedAt);
      if (event.outcome === 'missed') {
        miss(next, [event.line]);
        for (const id of event.line.termIds) changeWord(next, id, 'unknown', 'practice');
      }
      break;
  }
  return next;
}
