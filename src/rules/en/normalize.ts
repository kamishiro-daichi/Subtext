import { adjustDate, dateMatch, localDate, monthAndDay, nearestMonthDay, weekdayDate, type DateMatch } from '../calendar';

const weekdays = ['sun(?:day)?', 'mon(?:day)?', 'tue(?:s(?:day)?)?', 'wed(?:nesday)?', 'thu(?:rs?(?:day)?)?', 'fri(?:day)?', 'sat(?:urday)?'];
const months = ['jan(?:uary)?', 'feb(?:ruary)?', 'mar(?:ch)?', 'apr(?:il)?', 'may', 'jun(?:e)?', 'jul(?:y)?', 'aug(?:ust)?', 'sep(?:t(?:ember)?)?', 'oct(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?'];
const simpleOrdinals = [
  'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth',
  'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth',
];
const ordinalDays = new Map([
  ...simpleOrdinals.map((name, index): [string, number] => [name, index + 1]),
  ...simpleOrdinals.slice(0, 9).map((name, index): [string, number] => [`twenty ${name}`, index + 21]),
  ['thirtieth', 30], ['thirty first', 31],
] as [string, number][]);
const ordinals = [...ordinalDays.keys()].sort((a, b) => b.length - a.length).map((key) => key.replace(' ', '[ -]')).join('|');
const ordinalPattern = `(?:\\d{1,2}(?:st|nd|rd|th)|${ordinals})`;
const monthPattern = months.join('|');
const monthFirst = new RegExp(`\\b(${monthPattern})\\.?\\s+(?:the\\s+)?(${ordinalPattern}|\\d{1,2})\\b(?:,?\\s+(\\d{4})\\b)?`, 'iu');
const dayFirst = new RegExp(`\\b(?:the\\s+)?(${ordinalPattern})\\s+of\\s+(${monthPattern})\\b(?:,?\\s+(\\d{4})\\b)?`, 'iu');
const bareDay = new RegExp(`\\b(?:the\\s+)?(${ordinalPattern})\\b`, 'giu');
const weekdayPattern = new RegExp(`\\b(?:(next|this)\\s+)?(${weekdays.join('|')})\\b`, 'iu');
const endOfMonth = /\b(?:end of (?:the |this )?month|month[- ]end|eom)\b/iu;
const endOfWeek = /\b(?:end of (?:the |this )?week|week[- ]end|eow)\b/iu;
const DAY_END = 'eod|cob|end of (?:the |business )?day|close of business';
const CLOCK = `(?:${DAY_END}|first thing|noon|lunchtime|lunch|midnight|\\d{1,2}(?::\\d{2})?\\s*[ap]\\.?m\\.?)`;
const earlierClock = new RegExp(`\\b${CLOCK}(?:\\s+on)?\\s+$`, 'iu');
const laterClock = new RegExp(`^\\s+(?:at\\s+)?(?:${DAY_END}|noon|midnight|morning|afternoon|evening|night|\\d{1,2}(?::\\d{2})?\\s*[ap]\\.?m\\.?)\\b`, 'iu');
const relativeDay = /\b(?:tomorrow|today)\b/iu;
const singleClock = new RegExp(`\\b(?:by|before|until|at)\\s+(${CLOCK})\\b`, 'iu');
const dayEnd = new RegExp(`\\b(?:${DAY_END})\\b`, 'iu');

function datePart(value: string): number | undefined {
  return /^\d/u.test(value) ? Number.parseInt(value, 10) : ordinalDays.get(value.toLowerCase().replace('-', ' '));
}

function monthPart(value: string): number {
  return months.findIndex((pattern) => new RegExp(`^${pattern}$`, 'iu').test(value));
}

export function englishWeekday(text: string): { day: number; scope: 'next' | 'this' | 'nearest'; evidence: string; index: number } | undefined {
  const match = weekdayPattern.exec(text);
  if (!match) return undefined;
  const scope = match[1]?.toLowerCase();
  return {
    day: weekdays.findIndex((day) => new RegExp(`^${day}$`, 'iu').test(match[2])),
    scope: scope === 'this' || scope === 'next' ? scope : 'nearest',
    evidence: match[0],
    index: match.index,
  };
}

function withClock(text: string, index: number, core: string): string {
  const before = earlierClock.exec(text.slice(0, index))?.[0] ?? '';
  const after = laterClock.exec(text.slice(index + core.length))?.[0] ?? '';
  return before + core + after;
}

/** Resolves dates against the local calendar and keeps the literal spoken time phrase. */
export function extractEnglishDate(text: string, now: Date, correction = false): DateMatch | undefined {
  const first = monthFirst.exec(text);
  const second = dayFirst.exec(text);
  const named = first ?? second;
  if (named) {
    const month = monthPart(first ? named[1] : named[2]);
    const day = datePart(first ? named[2] : named[1]);
    const date = day === undefined ? undefined : monthAndDay(now, month, day, named[3] ? Number(named[3]) : undefined);
    return date && dateMatch(date, withClock(text, named.index, named[0]));
  }
  const weekday = englishWeekday(text);
  if (weekday) {
    return dateMatch(weekdayDate(now, weekday.day, weekday.scope), withClock(text, weekday.index, weekday.evidence));
  }
  const monthEnd = endOfMonth.exec(text);
  if (monthEnd) return dateMatch(localDate(now.getFullYear(), now.getMonth() + 1, 0), monthEnd[0]);
  const weekEnd = endOfWeek.exec(text);
  if (weekEnd) return dateMatch(weekdayDate(now, 5, 'nearest'), weekEnd[0]);
  const relative = relativeDay.exec(text);
  if (relative) return dateMatch(adjustDate(now, /^tomorrow$/iu.test(relative[0]) ? 1 : 0), withClock(text, relative.index, relative[0]));
  for (const match of text.matchAll(bareDay)) {
    const prefix = text.slice(0, match.index);
    const suffix = text.slice(match.index + match[0].length);
    const timed = /\b(?:by|before|until|on|due|deadline(?:\s+is)?|no later than)\s*$/iu.test(prefix);
    const standalone = /^\s*$/u.test(prefix) && /^\s*[.!?,;]?\s*$/u.test(suffix);
    if ((!timed && !standalone && !correction) || !/^\s*(?:[.!?,;]|$|at\b|instead\b|to\b)/iu.test(suffix)) continue;
    const day = datePart(match[1]);
    const date = day === undefined ? undefined : nearestMonthDay(now, day);
    if (date) return dateMatch(date, withClock(text, match.index, match[0]));
  }
  const end = dayEnd.exec(text);
  if (end) return dateMatch(now, end[0]);
  const timed = singleClock.exec(text);
  return timed && timed[1].toLowerCase() !== 'first thing' ? { evidence: timed[0] } : undefined;
}
