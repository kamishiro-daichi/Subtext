import { findTerms } from '../dict';
import { dayAtTime } from '../i18n/interpreter-lines';
import { englishRules } from '../rules/en';
import { englishMeasurementUnits } from '../rules/en/quantities';
import { japaneseRules } from '../rules/ja';
import { extractClockTimes, extractDate, extractNumbers, type Language, type RuleContext } from '../rules';
import type { TranslationLanguage } from './guard';
import { isModelInput } from './redaction';

export interface TranslationInput {
  original: string;
  plain?: string;
  /** Translate exactly these words. A phrase from the dictionary may not stand in for the whole line (the interpreter). */
  wholeLine?: boolean;
  from: Language;
  to: TranslationLanguage;
  context?: RuleContext;
}

export interface TranslationResult {
  text: string;
  source: 'dictionary' | 'original' | 'nano' | 'translator';
}

export type Translate = (text: string, from: Language, to: TranslationLanguage) => Promise<string | null>;

interface DeviceTranslator {
  availability(pair: { sourceLanguage: Language; targetLanguage: TranslationLanguage }): Promise<string>;
  create(pair: { sourceLanguage: Language; targetLanguage: TranslationLanguage }): Promise<{
    translate(text: string): Promise<string>;
    destroy(): void;
  }>;
}

function translatorProvider(): DeviceTranslator | null {
  const mobile = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile;
  const tabletDesktopMode = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  if (mobile || tabletDesktopMode || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return null;
  return (window as Window & { Translator?: DeviceTranslator }).Translator ?? null;
}

/** Whether the browser's own on-device translator can do this pair now (nothing is sent anywhere). */
export async function translatorReady(from: Language, to: TranslationLanguage): Promise<boolean> {
  try {
    return await translatorProvider()?.availability({ sourceLanguage: from, targetLanguage: to }) === 'available';
  } catch { return false; }
}

export const chromeTranslation: Translate = async (text, from, to) => {
  const provider = translatorProvider();
  if (!provider) return null;
  const pair = { sourceLanguage: from, targetLanguage: to };
  if (await provider.availability(pair) !== 'available') return null;
  const session = await provider.create(pair);
  try { return await session.translate(text); }
  finally { session.destroy(); }
};

// Translate the surrounding sentence. Restore each protected fact from the source only
// after an exact one-to-one match; reordered placeholders are allowed across languages.
const quantityUnit = new RegExp('(?:percent|per cent|times|' + englishMeasurementUnits + ')$', 'iu');
// Numeric words outside the placeholders would be new quantities. Spanish has no meeting-rule parser.
const spanishFigure = /\b(?:cero|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci\p{L}+|veint\p{L}+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien(?:to)?|\p{L}+cient[oa]s|mil|mill[oó]n(?:es)?)\b/iu;

function dateWords(evidence: string, iso: string, from: Language, to: TranslationLanguage): string {
  // "Friday at 3 pm": the day and the time are said in the other language together, the time as on a clock.
  const timed = /^(.+?)\s+at\s+(.+)$/iu.exec(evidence);
  const clock = timed ? extractClockTimes(timed[2]!, from)[0] : undefined;
  if (timed && clock?.evidence.trim().toLowerCase() === timed[2]!.trim().toLowerCase() && (to === 'ja' || to === 'es')) {
    const time = clock.explicitPeriod ? clock.value : clock.value.replace(/^0/u, '');
    return dateWords(timed[1]!, iso, from, to) + dayAtTime[to] + time;
  }
  const date = new Date(iso + 'T12:00:00Z');
  const weekday = (locale: TranslationLanguage, width: 'short' | 'long') =>
    new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' }).format(date);
  const widths = ['short', 'long'] as const;
  if (widths.some((width) => weekday(from, width).toLowerCase() === evidence.toLowerCase())) {
    return weekday(to, 'long');
  }
  const relative = (locale: TranslationLanguage) => new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const days of [0, 1]) {
    if (evidence.toLowerCase() === relative(from).format(days, 'day')) return relative(to).format(days, 'day');
  }
  return evidence;
}

export function protectTranslationFacts(text: string, lang: Language, context: RuleContext = {}, to: TranslationLanguage = lang) {
  if (!isModelInput(text) || /[⟦⟧]/u.test(text)) return null;
  const facts: { start: number; end: number; value: string }[] = [];
  function protect(start: number, evidence: string, value = evidence) {
    const end = start + evidence.length;
    if (start >= 0 && !facts.some((fact) => fact.start < end && start < fact.end)) {
      facts.push({ start, end, value });
    }
  }
  const names = (lang === 'en' ? englishRules : japaneseRules).names(text, context);
  for (const name of names) protect(name.offset, name.evidence);
  let remaining = text;
  for (let date = extractDate(remaining, lang, context.now); date; date = extractDate(remaining, lang, context.now)) {
    const at = remaining.indexOf(date.evidence);
    if (at < 0 || !date.evidence.length) break;
    // A date may include a time of day or qualifier; preserve its full extent.
    if (date.value) protect(at, date.evidence, dateWords(date.evidence, date.value, lang, to));
    remaining = remaining.slice(0, at) + ' '.repeat(date.evidence.length) + remaining.slice(at + date.evidence.length);
  }
  for (const clock of extractClockTimes(text, lang)) {
    protect(clock.index, clock.evidence, clock.explicitPeriod ? clock.value : clock.value.replace(/^0/u, ''));
  }
  for (const number of extractNumbers(text, lang)) {
    const bareAmount = lang === 'en' && /^[a-z -]+$/iu.test(number.evidence) &&
      !quantityUnit.test(number.evidence);
    protect(number.index, number.evidence, bareAmount ? String(number.value) : number.evidence);
  }
  // Keep numeric parts of identifiers (e.g. room 402) which are intentionally not quantity pins.
  for (const match of text.matchAll(/\d+(?:[.,]\d+)*/gu)) protect(match.index, match[0]);
  if (lang === 'en') {
    for (const match of text.matchAll(/\b\p{Lu}[\p{Ll}'’-]+/gu)) {
      // An unregistered name inside a sentence or in subject/vocative position.
      const inside = /[\p{L}\p{N}][,\s]+$/u.test(text.slice(0, match.index));
      const subject = /^(?:,\s|\s+(?:will|has|is|said|asks?|says?|needs?)\b)/iu.test(text.slice(match.index + match[0].length));
      if ((inside || subject) && !/^(?:I|It|He|She|That|This|The|What|Who|There|Yes|No|Sorry|Actually|Hey)$/u.test(match[0])) {
        protect(match.index, match[0]);
      }
    }
  }
  facts.sort((a, b) => a.start - b.start);
  const chunks: string[] = [];
  let offset = 0;
  for (const [index, fact] of facts.entries()) {
    chunks.push(text.slice(offset, fact.start), '⟦' + index + '⟧');
    offset = fact.end;
  }
  const input = chunks.join('') + text.slice(offset);
  return {
    input,
    restore(translated: string): string | null {
      if (!translated.trim() || translated.length > 3000 || /[\r\n]/u.test(translated)) return null;
      if (translated.trim() === input.trim() && /\p{L}/u.test(input.replace(/⟦\d+⟧/gu, ''))) return null;
      const used = new Set<number>();
      let invalid = false;
      const restored = translated.trim().replace(/⟦(\d+)⟧/gu, (token, key: string) => {
        const index = Number(key);
        if (used.has(index) || !facts[index] || token !== '⟦' + index + '⟧') {
          invalid = true;
          return '';
        }
        used.add(index);
        return facts[index].value;
      });
      const freeText = translated.replace(/⟦\d+⟧/gu, '');
      if (invalid || used.size !== facts.length || /[⟦⟧\p{N}]/u.test(freeText)) return null;
      const addedFigure = to === 'es' ? spanishFigure.test(freeText)
        : extractNumbers(freeText, to).length > 0 || extractClockTimes(freeText, to).length > 0;
      if (addedFigure) return null;
      return restored;
    },
  };
}

export async function translateLine(input: TranslationInput, nano: Translate, chrome: Translate = chromeTranslation): Promise<TranslationResult | null> {
  const { original, from, to, context } = input;
  const phrase = input.wholeLine ? undefined : findTerms(original, from).find((term) => term.kind === 'phrase');
  const gloss = from === to ? phrase?.gloss : to === 'ja' ? phrase?.ja : undefined;
  if (gloss) return { text: gloss, source: 'dictionary' };
  // For an indirect reply, translate its meaning, independent of the UI's labelled explanation.
  const plain = phrase?.gloss || input.plain?.trim() || original;
  if (from === to) return { text: plain, source: 'original' };
  const facts = protectTranslationFacts(plain, from, context, to);
  if (!facts) return null;
  for (const [source, translate] of [['nano', nano], ['translator', chrome]] as const) {
    try {
      const result = await translate(facts.input, from, to);
      const text = result && facts.restore(result);
      if (text) return { text, source };
    } catch {
      // The local language pair can disappear between the availability check and the request.
    }
  }
  return null;
}
