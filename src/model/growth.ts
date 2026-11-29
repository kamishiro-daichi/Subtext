import work from '../../data/practice/en.json';
import everyday from '../../data/practice/everyday.en.json';
import type { WordLevel } from '../dict';
import { extractPins } from '../rules';
import { chooseHelp, lineStakes, type HelpTarget } from './help';
import { DIMENSIONS, lineLoads } from './loads';
import { comfortRadii } from './memory';
import { LOAD_SLOPE, type ListenerPosterior } from './listener';
import type { ListenerSnapshot } from './snapshots';

export type ZoneAxes = [number, number, number];

const referenceDate = new Date('2026-11-22T12:00:00.000Z');
export function practiceReference() {
  return [everyday, work].flatMap((script) => {
    const context = { ownName: 'Sam', now: referenceDate,
      registeredNames: script.characters.map(({ name }) => name.replace(/^Ms\. /u, '')) };
    return [...script.rounds, ...script.round3.variants].flatMap(({ lines }) => lines.map((line) => {
      const text = line.text.replaceAll('{name}', 'Sam');
      const pins = extractPins(text, 'en', context);
      const phrases = 'phrases' in line ? line.phrases as readonly string[] : undefined;
      return { text, pins, stakes: lineStakes(pins, context.ownName), phrases };
    }));
  });
}

export function fadingHelp(posterior: ListenerPosterior, older: ListenerSnapshot | undefined,
  target: HelpTarget, probabilityNew: (termId: string, level?: WordLevel) => number) {
  // Compare both means against the same words and stakes, without pace backlog or uncertainty.
  const prior = older ? { ...posterior, means: older.means } : undefined;
  let now = 0;
  let before = 0;
  const corpus = practiceReference();
  for (const { text, pins, stakes, phrases } of corpus) {
    const slots = lineLoads(text, 'en', pins, { phrases, probabilityNew, now: referenceDate });
    const options = { target, stakes, backlog: 0, uncertainty: false };
    if (chooseHelp(posterior, slots, options).level > 1) now++;
    if (prior && chooseHelp(prior, slots, options).level > 1) before++;
  }
  return { now, before: older ? before : undefined, total: corpus.length };
}

// Stratify each independent Gaussian marginal across the same eight quantiles.
const quantiles = [-1.534, -0.887, -0.489, -0.157, 0.157, 0.489, 0.887, 1.534];
const permutation = [1, 3, 5, 7, 3, 5];
const axes = ['words', 'logic', 'figures'] as const;

export function zoneSamples(posterior: ListenerPosterior, target: HelpTarget): ZoneAxes[] {
  return quantiles.map((_, sample) => {
    const means = { ...posterior.means };
    for (const [index, key] of (['m', ...DIMENSIONS] as const).entries()) {
      const quantile = quantiles[(sample * permutation[index] + index) % quantiles.length];
      means[key] += quantile / Math.sqrt(posterior.precision[key]);
    }
    return comfortRadii(means, target);
  });
}

export function describeZone(posterior: ListenerPosterior, today: ZoneAxes, older?: ZoneAxes) {
  const precision = posterior.precision;
  const evidence = posterior.evidence;
  const variance = (first: keyof typeof precision, second?: keyof typeof precision) =>
    1 / precision.m + (second ? (1 / precision[first] + 1 / precision[second]) / 4 : 1 / precision[first]);
  const uncertainty = [variance('words'), variance('logic', 'changes'), variance('figures', 'pace')];
  const exposure = [evidence.words.seen, evidence.logic.seen + evidence.changes.seen, evidence.figures.seen + evidence.pace.seen];
  const leastCertain = uncertainty.indexOf(Math.max(...uncertainty));
  const changes = older ? today.map((radius, index) => radius - older[index]) : [0, 0, 0];
  // An intercept changes by 1 / lambda for each unit of change in the log odds.
  const significant = changes.map((change, i) => change > Math.sqrt(uncertainty[i]) / LOAD_SLOPE ? change : 0);
  const largest = Math.max(...significant);
  const improvement = largest > 0 ? axes[significant.indexOf(largest)] : undefined;
  return { weakestEvidence: axes[leastCertain], thin: exposure[leastCertain] < 5, improvement };
}
