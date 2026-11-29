import { lookupTerm } from '../dict';
import { checkIntent } from '../intent';
import type { RuleContext } from '../rules';
import { escapeRegExp } from '../rules/matching';
import type { AiLanguage } from './guard';
import { parseRecap, type RecapContent } from './prompts';

const featureLabels = {
  number: 'numbers', name: 'names', deadline: 'dates and deadlines', condition: 'conditions and negation',
  correction: 'corrections', unknown_word: 'unfamiliar terms', long_sentence: 'long sentences',
  question_to_me: 'questions addressed to them',
} as const;
const summaryTokens = new WeakMap<TwinSummary, AiLanguage>();

export interface TwinSummary {
  readonly text: string;
}

interface SummaryOptions {
  language: AiLanguage;
  missFeatures: readonly (keyof typeof featureLabels)[];
  unknownTerms: readonly string[];
  shortLines?: boolean;
  annotateHardWords?: boolean;
}

export const fictionalRecapSummaries = {
  alex: 'The listener is newer to specialist terms and often loses track of conditions. Prefer plain words.',
  mika: 'The listener knows specialist terms and often loses track of numbers and corrections. Prefer short lines.',
} as const;

export type RecapPersona = keyof typeof fictionalRecapSummaries;

export function buildTwinSummary(options: SummaryOptions): TwinSummary {
  const features = (Object.keys(featureLabels) as (keyof typeof featureLabels)[])
    .filter((key) => options.missFeatures.includes(key)).map((key) => featureLabels[key]);
  const phrases = [];
  if (features.length) phrases.push(`The listener often loses track of ${features.join(', ')}.`);
  if (options.shortLines) phrases.push('Prefer short lines.');
  if (options.annotateHardWords) phrases.push('Prefer plain words and glosses for unfamiliar terms.');
  const terms = [...new Set(options.unknownTerms.flatMap((term) => {
    const known = lookupTerm(term, options.language);
    return known ? [known.term] : [];
  }))].sort();
  const unknown: string[] = [];
  for (const term of terms) {
    const candidate = `The listener may not know: ${[...unknown, term].join(', ')}.`;
    if ([...phrases, candidate].join(' ').split(/\s+/u).length > 60) break;
    unknown.push(term);
  }
  if (unknown.length) phrases.unshift(`The listener may not know: ${unknown.join(', ')}.`);
  const summary = Object.freeze({ text: phrases.join(' ') || 'Use clear wording for the listener.' });
  summaryTokens.set(summary, options.language);
  return summary;
}

export function readTwinSummary(summary: TwinSummary, language: AiLanguage): string | null {
  return summaryTokens.get(summary) === language ? summary.text : null;
}

export function recapInput(lines: readonly string[], summary?: string): string {
  return JSON.stringify({ lines, summary });
}

export function recapGlossesFor(glosses: RecapContent['glosses'], originals: readonly string[], lang: AiLanguage) {
  const normalized = originals.map((line) => line.normalize('NFKC').toLocaleLowerCase(lang));
  return glosses.filter(({ term }) => {
    const wording = term.trim().normalize('NFKC').toLocaleLowerCase(lang);
    const wholeWord = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(wording)}(?![\\p{L}\\p{N}])`, 'u');
    return normalized.some((line) => lang === 'ja' ? line.includes(wording) : wholeWord.test(line));
  });
}

export function verifyRecap(raw: string, originals: readonly string[], lang: AiLanguage,
  context: RuleContext = {}): RecapContent | null {
  const content = parseRecap(raw);
  if (!content) return null;
  const fixed = { ...context, now: context.now ?? new Date() };
  const seen = new Set<number>();
  for (const { source, text } of content.lines) {
    if (source >= originals.length || seen.has(source) || !checkIntent(originals[source], text, lang, fixed).passed) return null;
    seen.add(source);
  }
  if (recapGlossesFor(content.glosses, originals, lang).length !== content.glosses.length) return null;
  return content;
}
