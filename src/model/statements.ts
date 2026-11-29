import { DIMENSIONS, type Dimension } from './loads';
import { priorShift, type ListenerEvidence, type ListenerPosterior } from './listener';

export type StatementDirection = 'weakness' | 'strength';
export type ListenerStatementKind = 'early' | 'firm' | 'strength';
export type ListenerStatementAction = 'confirm' | 'suppress' | 'forget';

export interface ListenerStatement {
  dimension: Dimension;
  kind: ListenerStatementKind;
  probability: number;
  contrast: number;
  evidence: ListenerEvidence;
  confirmed: boolean;
}

// Standard normal CDF, Abramowitz and Stegun 26.2.17 (error < 7.5e-8).
function normalCdf(z: number): number {
  const x = Math.abs(z);
  const t = 1 / (1 + 0.2316419 * x);
  const tail = Math.exp(-(x ** 2) / 2) / Math.sqrt(2 * Math.PI) *
    t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - tail : tail;
}

export function listenerContrast(posterior: ListenerPosterior, dimension: Dimension) {
  const others = DIMENSIONS.filter((candidate) => candidate !== dimension);
  const otherMean = others.reduce((sum, candidate) => sum + posterior.means[candidate], 0) / others.length;
  const otherVariance = others.reduce((sum, candidate) => sum + 1 / posterior.precision[candidate], 0);
  const mean = posterior.means[dimension] - otherMean;
  const deviation = Math.sqrt(1 / posterior.precision[dimension] + otherVariance / others.length ** 2);
  return { mean, deviation };
}

export function listenerStatements(posterior: ListenerPosterior): ListenerStatement[] {
  const statements: ListenerStatement[] = [];
  for (const dimension of DIMENSIONS) {
    const evidence = { ...posterior.evidence[dimension] };
    const feedback = posterior.feedback[dimension];
    const { mean: contrast, deviation } = listenerContrast(posterior, dimension);
    const early = normalCdf(contrast / deviation);
    const firm = normalCdf((contrast - 0.4) / deviation);
    const strength = normalCdf((-contrast - 0.4) / deviation);
    if (feedback.weakness !== -1 && evidence.misses >= 3 && firm >= 0.8) {
      statements.push({ dimension, kind: 'firm', probability: firm, contrast, evidence, confirmed: feedback.weakness === 1 });
    } else if (feedback.weakness !== -1 && evidence.misses >= 0.8 && early >= 0.8) {
      statements.push({ dimension, kind: 'early', probability: early, contrast, evidence, confirmed: feedback.weakness === 1 });
    } else if (feedback.strength !== -1 && evidence.successes >= 3 && strength >= 0.8) {
      statements.push({ dimension, kind: 'strength', probability: strength, contrast, evidence, confirmed: feedback.strength === 1 });
    }
  }
  return statements;
}

export function correctListenerStatement(
  posterior: ListenerPosterior, dimension: Dimension, direction: StatementDirection, action: ListenerStatementAction,
): ListenerPosterior {
  if (!DIMENSIONS.includes(dimension)) return posterior;
  const previous = posterior.feedback[dimension];
  if (action === 'forget') {
    return {
      ...posterior,
      means: { ...posterior.means, [dimension]: 0 },
      precision: { ...posterior.precision, [dimension]: 1 / 0.6 ** 2 },
      evidence: { ...posterior.evidence, [dimension]: { misses: 0, directMisses: 0, successes: 0, seen: 0 } },
      setup: { ...posterior.setup, [dimension]: 0 },
      feedback: { ...posterior.feedback, [dimension]: { weakness: 0, strength: 0 } },
    };
  }

  const next = action === 'confirm' ? 1 : -1;
  if (previous[direction] === next) return posterior;
  const step = direction === 'weakness' ? priorShift : -priorShift;
  const before = posterior.means[dimension];
  const recipient = action === 'confirm' ? before + step : direction === 'weakness' ? Math.min(0, before) : Math.max(0, before);
  return {
    ...posterior,
    means: { ...posterior.means, [dimension]: recipient },
    feedback: { ...posterior.feedback, [dimension]: { ...previous, [direction]: next } },
  };
}
