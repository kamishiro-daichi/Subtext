import { buildTwinSummary } from '../ai';
import { lookupTermById } from '../dict';
import type { Language } from '../i18n';
import { posteriorFor } from '../model/listener';
import type { Dimension } from '../model/loads';
import { listenerStatements } from '../model/statements';
import type { TwinFeature, TwinState } from './index';

const summaryFeatures: Record<Dimension, readonly TwinFeature[]> = {
  words: ['unknown_word'],
  figures: ['number', 'deadline'],
  logic: ['condition'],
  changes: ['correction'],
  pace: ['name', 'long_sentence'],
};

export function listenerSummary(twin: TwinState, language: Language, preferences: {shortLines:boolean; annotateHardWords:boolean}) {
  const unknownTerms = Object.entries(twin.words).flatMap(([id, word]) => {
    if (word?.state !== 'unknown' && word?.state !== 'learning') return [];
    const match = lookupTermById(id);
    return match?.language === language ? [match.entry.term] : [];
  });
  return buildTwinSummary({
    language, unknownTerms,
    missFeatures: listenerStatements(posteriorFor(twin)).flatMap(({ kind, dimension }) =>
      kind === 'firm' ? summaryFeatures[dimension] : []),
    shortLines: preferences.shortLines, annotateHardWords: preferences.annotateHardWords,
  });
}
