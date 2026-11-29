import { dateMatch, localISO, monthDate, weekdayDate, type DateMatch } from './calendar';
import { englishClockTimes } from './en/clock';
import { englishWeekday, extractEnglishDate } from './en/normalize';
import { extractJaDate, jaWeekday } from './ja/normalize';
import { englishMeasurementUnits, isEnglishQuantityMatch } from './en/quantities';
import { isJapaneseQuantityMatch, japaneseLetterScale } from './ja/quantities';
import type { ClockMatch, Language } from './types';

const EN_SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const EN_SCALE: Record<string, number> = { thousand: 1_000, million: 1_000_000, billion: 1_000_000_000 };
const EN_SUFFIX_SCALE: Record<string, number> = { k: 1_000, m: 1_000_000, b: 1_000_000_000, ...EN_SCALE };
const EN_DIGIT = 'zero|one|two|three|four|five|six|seven|eight|nine';
const EN_TEENS = Object.keys(EN_SMALL).slice(10, 20).join('|');
const EN_TENS = Object.keys(EN_SMALL).slice(20).join('|');
const EN_UNDER_HUNDRED = `(?:(?:${EN_TENS})(?:[ -]+(?:${EN_DIGIT}))?|${EN_TEENS}|${EN_DIGIT})`;
const EN_GROUP = `(?:(?:${EN_DIGIT})[ -]+hundred(?:(?:[ -]+|\\s+and\\s+)${EN_UNDER_HUNDRED})?|${EN_UNDER_HUNDRED})`;
const EN_SCALE_WORD = Object.keys(EN_SCALE).join('|');
const EN_HALF = /[ -]+and[ -]+(?:a|one)[ -]+half$/iu;
const EN_WORD_NUMBER = `(?:(?:${EN_GROUP})[ -]+(?:${EN_SCALE_WORD})[ -]+(?:and[ -]+)?){0,3}${EN_GROUP}(?:\\s+point(?:[ -]+(?:${EN_DIGIT}))+)?`;
const DECIMAL = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
const JA_DIGITS = '〇零一二三四五六七八九十百千万億兆';
const JA_AMOUNT = `(?:${DECIMAL}|[${JA_DIGITS}])(?:[${JA_DIGITS}]|${DECIMAL})*(?:点[〇零一二三四五六七八九0-9]+)?`;
const EN_NUMBER = new RegExp(
  `(?<![\\p{L}\\p{N}_])(?:negative |minus |[+−-])?\\p{Sc}?(${DECIMAL}|${EN_WORD_NUMBER}(?:[ -]+and[ -]+(?:a|one)[ -]+half)?)(?:\\s*)(percent|per cent|%|billion|million|thousand|times|${englishMeasurementUnits}|[kmbx])?(?![\\p{L}\\p{N}_])`,
  'giu',
);
const JA_NUMBER = new RegExp(`(?:マイナス\\s*|[+−-])?([¥$])?(${JA_AMOUNT})(?:(?<scale>[kKmMbB])(?![A-Za-z0-9]))?(?:\\s*)(パーセント|%|割(?:\\s*${JA_AMOUNT}分)?(?:\\s*${JA_AMOUNT}厘)?|倍|円|ドル|ユーロ|ポンド|セント)?`, 'gu');

function englishNumber(token: string): number {
  if (/^\d/u.test(token)) return Number(token.replaceAll(',', ''));
  const half = EN_HALF.test(token) ? 0.5 : 0;
  const [whole, decimal = ''] = token.replace(EN_HALF, '').toLowerCase().split(/\s+point\s+/u);
  let total = 0;
  let group = 0;
  for (const word of whole.split(/[ -]+/u)) {
    if (word === 'hundred') group = (group || 1) * 100;
    else if (word in EN_SCALE) {
      total += (group || 1) * EN_SCALE[word];
      group = 0;
    } else group += EN_SMALL[word] ?? 0;
  }
  const fraction = decimal && Number(`0.${decimal.split(/[ -]+/u).map((digit) => EN_SMALL[digit]).join('')}`);
  return total + group + Number(fraction) + half;
}

const JA_DIGIT_VALUES: Record<string, string> = {
  〇: '0', 零: '0', 一: '1', 二: '2', 三: '3', 四: '4', 五: '5', 六: '6', 七: '7', 八: '8', 九: '9',
};
const JA_SMALL: Record<string, number> = { 十: 10, 百: 100, 千: 1_000 };
const JA_SCALE: Record<string, number> = { 万: 10_000, 億: 100_000_000, 兆: 1_000_000_000_000 };

export function japaneseNumber(raw: string): number {
  const [integer, fraction] = raw.normalize('NFKC').replaceAll(',', '').split('点');
  let total = 0;
  let group = 0;
  let digits = '';
  for (const character of integer) {
    if (character in JA_SMALL) {
      group += (digits ? Number(digits) : 1) * JA_SMALL[character];
      digits = '';
    } else if (character in JA_SCALE) {
      const leading = group + Number(digits);
      total += (group || digits ? leading : 1) * JA_SCALE[character];
      group = 0;
      digits = '';
    } else digits += JA_DIGIT_VALUES[character] ?? character;
  }
  return total + group + Number(digits) + (fraction ? Number(`0.${[...fraction].map((digit) => JA_DIGIT_VALUES[digit] ?? digit).join('')}`) : 0);
}

function hasJapaneseNumberContext(number: string, ending: string, following: string): boolean {
  if (ending || /[\d点]/u.test(number)) return true;
  if (/^[百千万億兆]$/u.test(number) && /^が一/u.test(following)) return false;
  if (number === '十' && /^分(?:な|に|です|あ)/u.test(following)) return false;
  return !/^\p{L}/u.test(following)
    || /^(?:件|個|本|枚|部|人|社|名|台|回|日|月|年|時|分|秒|度|冊|点|脚|席|杯|通|袋|組|口|機|つ|とな|です|でし|ほど|くらい|に|が|を|は|の|と)/u.test(following);
}

const japaneseClock = /(?<![\d０-９〇零一二三四五六七八九十])(?<period>午前|午後)?(?<hour>[\d０-９〇零一二三四五六七八九十]{1,3})時(?!間)(?:(?<minute>[\d０-９〇零一二三四五六七八九十]{1,3})分|(?<half>半))?/gu;

export function extractClockTimes(text: string, lang: Language, options: { bareHour?: boolean } = {}): ClockMatch[] {
  if (lang === 'en') return englishClockTimes(text, options.bareHour);
  const written = englishClockTimes(text);
  const spoken = Array.from(text.matchAll(japaneseClock)).flatMap((match) => {
    const { period, hour, minute, half } = match.groups!;
    const hours = japaneseNumber(hour);
    const minutes = minute ? japaneseNumber(minute) : half ? 30 : 0;
    if (hours > (period ? 12 : 23) || minutes > 59) return [];
    const value = period ? hours % 12 + (period === '午後' ? 12 : 0) : hours;
    return [{ value: `${String(value).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
      index: match.index, evidence: match[0], explicitPeriod: Boolean(period || hours > 12) }];
  });
  return [...written, ...spoken].sort((left, right) => left.index - right.index);
}

export interface NumberMatch {
  value: number;
  evidence: string;
  index: number;
}

/** Recognizes written quantities and common spoken number forms in source order. */
export function extractNumbers(text: string, lang: Language): NumberMatch[] {
  const normalized = text.normalize('NFKC');
  const sourceOffsets: number[] = [];
  if (text !== normalized) {
    let offset = 0;
    const clusters = typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter().segment(text), (part) => part.segment) : [...text];
    for (const cluster of clusters) {
      for (let index = 0; index < cluster.normalize('NFKC').length; index += 1) sourceOffsets.push(offset);
      offset += cluster.length;
    }
    sourceOffsets.push(text.length);
  }
  const numbers: NumberMatch[] = [];
  const times = extractClockTimes(text, lang);
  function record(value: number, match: RegExpMatchArray): void {
    if (!Number.isFinite(value) || match.index === undefined) return;
    const normalizedEnd = match.index + match[0].trimEnd().length;
    const start = sourceOffsets[match.index] ?? match.index;
    const end = sourceOffsets[normalizedEnd] ?? normalizedEnd;
    if (!times.some((clock) => clock.index < end && start < clock.index + clock.evidence.length)) {
      numbers.push({ value, evidence: text.slice(start, end), index: start });
    }
  }
  if (lang === 'en') {
    for (const match of normalized.matchAll(EN_NUMBER)) {
      if (!isEnglishQuantityMatch(match, normalized)) continue;
      const [, amount, unit = ''] = match;
      const suffix = unit.toLowerCase();
      const sign = /^(?:negative |minus |[−-])/iu.test(match[0]) ? -1 : 1;
      const scale = EN_SUFFIX_SCALE[suffix] ?? 1;
      const number = sign * englishNumber(amount);
      record(/^(?:%|percent|per cent)$/u.test(suffix) ? number / 100 : number * scale, match);
    }
  } else {
    for (const match of normalized.matchAll(JA_NUMBER)) {
      if (!isJapaneseQuantityMatch(match, normalized)) continue;
      const [, currency, amount, , suffix] = match;
      const following = normalized.slice(match.index + match[0].length);
      if (!hasJapaneseNumberContext(amount, currency ?? suffix ?? '', following)) continue;
      const sign = /^(?:マイナス|[−-])/u.test(match[0]) ? -1 : 1;
      const number = sign * japaneseNumber(amount) * japaneseLetterScale(match, normalized);
      if (suffix?.startsWith('割')) {
        const parts = new RegExp(`^割(?:\\s*(${JA_AMOUNT})分)?(?:\\s*(${JA_AMOUNT})厘)?$`, 'u').exec(suffix);
        const tenths = parts?.[1] ? japaneseNumber(parts[1]) : 0;
        const hundredths = parts?.[2] ? japaneseNumber(parts[2]) : 0;
        record(sign * (japaneseNumber(amount) * 100 + tenths * 10 + hundredths) / 1_000, match);
      } else if (suffix === '%' || suffix === 'パーセント') record(number / 100, match);
      else record(number, match);
    }
  }
  return numbers;
}

export function normalizeNumbers(text: string, lang: Language): number[] {
  return extractNumbers(text, lang).map((match) => match.value);
}

export type { DateMatch } from './calendar';

const isoPattern = /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/u;

/** Preserves exact date words for evidence and uses the browser's local calendar. */
export function extractDate(text: string, lang: Language, now = new Date(), correction = false): DateMatch | undefined {
  const iso = isoPattern.exec(text);
  if (iso) {
    const exact = monthDate(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return exact && dateMatch(exact, iso[0]);
  }
  return lang === 'en' ? extractEnglishDate(text, now, correction) : extractJaDate(text, now, correction);
}

/** “Actually Thursday” inherits an explicitly stated week from the prior deadline. */
export function reviseWeekday(current: string, previous: string, correction: string): string | undefined {
  const corrected = englishWeekday(correction) ?? jaWeekday(correction);
  const prior = englishWeekday(previous) ?? jaWeekday(previous);
  if (!corrected || corrected.evidence !== correction || corrected.scope !== 'nearest' ||
      !prior || prior.scope === 'nearest') return undefined;
  const [year, month, day] = current.split('-').map(Number);
  const date = monthDate(year, month - 1, day);
  return date ? localISO(weekdayDate(date, corrected.day, 'this')) : undefined;
}
