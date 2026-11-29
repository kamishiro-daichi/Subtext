import { lookupTermById, type WordLevel } from '../dict';
import { TWIN_FEATURES, type FeatureFeedback, type TwinFeature, type TwinLine, type TwinState, type TwinTotals } from './types';

const priorWeight = 4;
const liftThreshold = 1.5;
const minimumMisses = 3;
const minimumSelfCheckAsks = 10;
const earlyEvents = 5;

export function baseRate(twin: TwinState): number {
  return twin.totals.lines ? Math.max(0.05, twin.totals.misses / twin.totals.lines) : 0.1;
}

export interface FeatureEstimate {
  base: number;
  prior: number;
  rate: number;
  lift: number;
  hasEvidence: boolean;
  likely: boolean;
}

export function featureEstimate(twin: TwinState, feature: TwinFeature): FeatureEstimate {
  const { exposures, misses, prior: toldUs, feedback } = twin.features[feature];
  const base = baseRate(twin);
  const prior = toldUs ? 2 * base : base;
  const rate = (misses + priorWeight * prior) / (exposures + priorWeight);
  const lift = rate / base;
  const hasEvidence = misses >= minimumMisses || toldUs || feedback === 'confirmed';
  return { base, prior, rate, lift, hasEvidence, likely: hasEvidence && lift >= liftThreshold && feedback !== 'suppressed' };
}

export function predictUnknown(twin: TwinState, termId: string, level?: WordLevel): boolean {
  if (!twin.enabled) return false;
  const entry = lookupTermById(termId)?.entry;
  if (!entry) return false;
  const word = twin.words[termId];
  if (word?.state) return word.state !== 'known';
  const termLevel = level ?? entry.level;
  return twin.wordLevel !== null && termLevel !== undefined && termLevel > twin.wordLevel;
}

export type TwinReason =
  | { kind: 'feature'; feature: TwinFeature }
  | { kind: 'word'; termId: string };

export interface TwinFlag {
  flagged: boolean;
  reasons: TwinReason[];
}

export function flagLine(
  twin: TwinState, line: TwinLine, levelForTerm?: (termId: string) => WordLevel | undefined,
): TwinFlag {
  const reasons: TwinReason[] = [];
  if (twin.enabled) {
    for (const feature of TWIN_FEATURES) {
      if (feature !== 'unknown_word' && line.features.includes(feature) && featureEstimate(twin, feature).likely) {
        reasons.push({ kind: 'feature', feature });
      }
    }
    for (const termId of new Set(line.termIds)) {
      if (predictUnknown(twin, termId, levelForTerm?.(termId))) reasons.push({ kind: 'word', termId });
    }
    // If an unknown-word signal was recorded earlier but has no concrete term,
    // the aggregate feature can still explain the flag.
    if (!line.termIds.length && line.features.includes('unknown_word') && featureEstimate(twin, 'unknown_word').likely) {
      reasons.push({ kind: 'feature', feature: 'unknown_word' });
    }
  }
  return { flagged: reasons.length > 0, reasons };
}

export interface TwinStatement {
  feature: TwinFeature;
  source: 'setup' | 'learned';
  misses: number;
  events: number;
  lift: number;
  early: boolean;
  feedback: FeatureFeedback;
}

export function twinStatements(twin: TwinState): TwinStatement[] {
  const statements: TwinStatement[] = [];
  for (const feature of TWIN_FEATURES) {
    const { misses, events, prior, feedback } = twin.features[feature];
    if (feedback === 'suppressed') continue;
    const { lift } = featureEstimate(twin, feature);
    const evidence = { feature, misses, events, lift, feedback };
    if (prior) statements.push({ ...evidence, source: 'setup', early: false });
    const early = events < earlyEvents;
    const provisional = early && events >= 2;
    if (feedback === 'confirmed' || (lift >= liftThreshold && (misses >= minimumMisses || provisional))) {
      statements.push({ ...evidence, source: 'learned', early });
    }
  }
  return statements;
}

export type TwinSelfCheck = Pick<TwinTotals, 'asks' | 'flaggedLines' | 'askedLines' | 'flaggedAsked'>;

export function twinSelfCheck(twin: TwinState): TwinSelfCheck | undefined {
  const { asks, flaggedLines, askedLines, flaggedAsked } = twin.totals;
  return asks >= minimumSelfCheckAsks ? { asks, flaggedLines, askedLines, flaggedAsked } : undefined;
}
