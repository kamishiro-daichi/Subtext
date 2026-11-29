import { DIMENSIONS, type Dimension } from './loads';

type Parameter = 'm' | Dimension;
type Parameters = Record<Parameter, number>;

export interface ListenerEvidence {
  misses: number;
  directMisses: number;
  successes: number;
  seen: number;
}

type Feedback = -1 | 0 | 1;

export interface ListenerPosterior {
  means: Parameters;
  precision: Parameters;
  evidence: Record<Dimension, ListenerEvidence>;
  setup: Record<Dimension, 0 | 1>;
  feedback: Record<Dimension, { weakness: Feedback; strength: Feedback }>;
  lastConversationAt?: number;
}

export interface SlotLoad {
  dimension: Dimension;
  load: number;
}

export interface ListenerContext extends SlotLoad {
  backlog: number;
}

export type LabelSource = 'diagnostic' | 'part' | 'repair';
export type ListenerObservation =
  | { type: LabelSource; slot: ListenerContext; missed: boolean }
  | { type: 'rewind' | 'silence'; slots: readonly ListenerContext[] };

export const LOAD_SLOPE = 0.8;
const backlogSlope = 0.3;
const backlogTimeMs = 20_000;
const chanceOfPress = 0.6;
const overallPrior = Math.log(0.1 / 0.9);
const dimensionPrecision = 1 / 0.6 ** 2;
const dailyVariance = 0.02;
const dayMs = 86_400_000;
export const priorShift = 0.4;

function byDimension<T>(factory: (dimension: Dimension) => T): Record<Dimension, T> {
  return Object.fromEntries(DIMENSIONS.map((dimension) => [dimension, factory(dimension)])) as Record<Dimension, T>;
}

export function createListener(priors: readonly Dimension[] = []): ListenerPosterior {
  const setup = byDimension((dimension) => priors.includes(dimension) ? 1 : 0);
  return {
    means: { m: overallPrior, ...byDimension((dimension) => priorShift * setup[dimension]) },
    precision: { m: 1, ...byDimension(() => dimensionPrecision) },
    evidence: byDimension(() => ({ misses: 0, directMisses: 0, successes: 0, seen: 0 })),
    setup,
    feedback: byDimension(() => ({ weakness: 0, strength: 0 })),
  };
}

export function posteriorFor(twin: { listener?: ListenerPosterior }): ListenerPosterior {
  return twin.listener ?? createListener();
}

export function withSetupPriors(posterior: ListenerPosterior, priors: readonly Dimension[]): ListenerPosterior {
  const setup = byDimension((dimension) => priors.includes(dimension) ? 1 : 0);
  const means = { ...posterior.means };
  for (const dimension of DIMENSIONS) means[dimension] += priorShift * (setup[dimension] - posterior.setup[dimension]);
  return { ...posterior, means, setup };
}

export function personaListener(persona: 'alex' | 'mika'): ListenerPosterior {
  const posterior = createListener();
  posterior.means.m = Math.log(0.2 / 0.8);
  posterior.precision = { m: 100, ...byDimension(() => 100) };
  if (persona === 'alex') Object.assign(posterior.means, { words: 1, logic: 0.6 });
  else Object.assign(posterior.means, { figures: 0.8, changes: 1 });
  return posterior;
}

export function startConversation(posterior: ListenerPosterior, at: number): ListenerPosterior {
  if (!Number.isFinite(at)) return posterior;
  const last = posterior.lastConversationAt;
  if (last === undefined) return { ...posterior, lastConversationAt: at };
  if (at <= last) return posterior;
  const drift = dailyVariance * (at - last) / dayMs;
  const precisionAt = (parameter: Parameter) => 1 / (1 / posterior.precision[parameter] + drift);
  return {
    ...posterior,
    precision: { m: precisionAt('m'), ...byDimension(precisionAt) },
    lastConversationAt: at,
  };
}

export function nextBacklog(previous: number, previousLoad: number, elapsedMs: number): number {
  return previous * Math.exp(-Math.max(0, elapsedMs) / backlogTimeMs) + 0.5 * previousLoad;
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

function rawLogOdds(posterior: ListenerPosterior, { dimension, load, backlog }: ListenerContext): number {
  return posterior.means.m + posterior.means[dimension] + LOAD_SLOPE * (load - 1) + backlogSlope * backlog;
}

export function missProbability(posterior: ListenerPosterior, slot: ListenerContext, uncertainty = true): number {
  const odds = rawLogOdds(posterior, slot);
  if (!uncertainty) return sigmoid(odds);
  const variance = 1 / posterior.precision.m + 1 / posterior.precision[slot.dimension];
  return sigmoid(odds / Math.sqrt(1 + Math.PI * variance / 8));
}

export function understandingProbability(
  posterior: ListenerPosterior, slots: readonly ListenerContext[], uncertainty = true,
): number {
  return slots.reduce((probability, slot) => probability * (1 - missProbability(posterior, slot, uncertainty)), 1);
}

export function responsibilities(posterior: ListenerPosterior, slots: readonly ListenerContext[]): number[] {
  const probabilities = slots.map((slot) => missProbability(posterior, slot, false));
  const total = probabilities.reduce((sum, p) => sum + p, 0);
  return probabilities.map((p) => total > 0 ? p / total : 1 / probabilities.length);
}

function isContext(slot: ListenerContext): boolean {
  return DIMENSIONS.includes(slot.dimension) && Number.isFinite(slot.load) && slot.load >= 0 &&
    Number.isFinite(slot.backlog) && slot.backlog >= 0;
}

function step(posterior: ListenerPosterior, dimension: Dimension, gradient: number, curvature: number): void {
  for (const parameter of ['m', dimension] as const) {
    // The no-press likelihood can be locally convex. Keep the Gaussian proper
    // if the approximation reaches non-positive precision.
    const next = posterior.precision[parameter] - curvature;
    if (next <= 0 || !Number.isFinite(next)) continue;
    const mean = posterior.means[parameter] + gradient / next;
    if (!Number.isFinite(mean)) continue;
    posterior.precision[parameter] = next;
    posterior.means[parameter] = mean;
  }
}

function direct(
  posterior: ListenerPosterior, slot: ListenerContext, missed: boolean, weight: number, explicitlyLabelled: boolean,
): void {
  const p = missProbability(posterior, slot, false);
  step(posterior, slot.dimension, weight * (Number(missed) - p), -weight * p * (1 - p));
  const evidence = posterior.evidence[slot.dimension];
  evidence.seen += weight;
  if (missed) {
    evidence.misses += weight;
    if (explicitlyLabelled) evidence.directMisses++;
  } else evidence.successes += weight;
}

function silence(posterior: ListenerPosterior, slot: ListenerContext): void {
  const p = missProbability(posterior, slot, false);
  const first = -chanceOfPress * p * (1 - p) / (1 - chanceOfPress * p);
  const second = first * (1 - 2 * p) - first ** 2;
  step(posterior, slot.dimension, first, second);
  posterior.evidence[slot.dimension].seen++;
}

export function updateListener(posterior: ListenerPosterior, observation: ListenerObservation): ListenerPosterior {
  const slots = 'slots' in observation ? observation.slots.filter(isContext) : [];
  if ('slot' in observation ? !isContext(observation.slot) : !slots.length) return posterior;
  const next = {
    ...posterior,
    means: { ...posterior.means },
    precision: { ...posterior.precision },
    evidence: byDimension((dimension) => ({ ...posterior.evidence[dimension] })),
  };
  if ('slot' in observation) {
    direct(next, observation.slot, observation.missed, observation.type === 'diagnostic' ? 1 : 0.8, true);
  } else if (observation.type === 'silence') {
    for (const slot of slots) silence(next, slot);
  } else {
    const weights = responsibilities(posterior, slots);
    slots.forEach((slot, index) => direct(next, slot, true, 0.6 * weights[index], false));
  }
  return next;
}
