import everyday from '../../data/practice/everyday.en.json';
import work from '../../data/practice/en.json';
import type { Dimension } from '../model/loads';
import type { PracticeFeature } from './session';

export type PracticeScenario = 'everyday' | 'work';

export interface PracticeCharacter {
  id: string;
  name: string;
  voice: number;
  pitch: number;
}

export interface PracticeLineSpec {
  id: string;
  speaker: string;
  text: string;
  addressed?: boolean;
  replies?: readonly string[];
  phrases?: readonly string[];
}

export interface PracticeQuestion {
  id: string;
  target: string;
  question: string;
  options: readonly string[];
  answer: number;
  errors?: readonly (string | null)[];
  accept: { numbers?: readonly number[]; words?: readonly string[]; labels?: readonly string[] };
}

export interface PracticeRound {
  id: string;
  title: string;
  rate: number;
  help: boolean;
  lines: readonly PracticeLineSpec[];
  questions: readonly PracticeQuestion[];
}

interface PracticeVariant<Focus> extends PracticeRound {
  focus: readonly Focus[];
}

function withFinalRound<Focus>(script: {
  characters: readonly PracticeCharacter[];
  rounds: readonly PracticeRound[];
  round3: Pick<PracticeRound, 'title' | 'rate' | 'help'> & {
    variants: readonly (Omit<PracticeVariant<Focus>, 'title' | 'rate' | 'help'>)[];
  };
}) {
  const { title, rate, help, variants } = script.round3;
  return { characters: script.characters, rounds: script.rounds, variants: variants.map((variant) => ({ ...variant, title, rate, help })) };
}

export const practiceScenarioOrder = ['everyday', 'work'] as const;
export const practiceScripts = {
  everyday: withFinalRound<Dimension>(everyday as Parameters<typeof withFinalRound<Dimension>>[0]),
  work: withFinalRound<PracticeFeature>(work as Parameters<typeof withFinalRound<PracticeFeature>>[0]),
} as const;

function highestMean<Focus>(variants: readonly PracticeVariant<Focus>[], score: (feature: Focus) => number): PracticeRound {
  function average(round: PracticeVariant<Focus>): number {
    return round.focus.reduce((sum, feature) => sum + score(feature), 0) / round.focus.length;
  }
  return variants.reduce((best, other) => average(other) > average(best) ? other : best);
}

export function practiceFinalRound(scenario: PracticeScenario, score: {
  lift(feature: PracticeFeature): number;
  tendency(dimension: Dimension): number;
}): PracticeRound {
  return scenario === 'everyday' ? highestMean(practiceScripts.everyday.variants, score.tendency)
    : highestMean(practiceScripts.work.variants, score.lift);
}

interface PracticeSource {
  readonly line: Readonly<PracticeLineSpec>;
  readonly character: Readonly<PracticeCharacter>;
  readonly cloudGroup: readonly Readonly<Pick<PracticeLineSpec, 'id' | 'text'>>[];
  readonly adaptive: boolean;
}

const sources = new Map<string, PracticeSource>();
function fixedCloudGroup(lines: readonly PracticeLineSpec[]): PracticeSource['cloudGroup'] {
  return Object.freeze(lines.map(({ id, text }) => Object.freeze({ id, text })));
}

for (const script of Object.values(practiceScripts)) {
  // Both fictional variants keep the model's adaptive selection private.
  const bothVariants = fixedCloudGroup(script.variants.flatMap(({ lines }) => lines));
  for (const round of [...script.rounds, ...script.variants]) {
    const cloudGroup = round.help ? bothVariants : fixedCloudGroup(round.lines);
    for (const line of round.lines) {
      const character = script.characters.find(({ id }) => id === line.speaker);
      if (character) sources.set(line.id, Object.freeze({
        line: Object.freeze({ ...line }), character: Object.freeze({ ...character }), adaptive: round.help, cloudGroup,
      }));
    }
  }
}

export function practiceSource(id: string): PracticeSource | undefined {
  return sources.get(id);
}
