import type { ClockMatch } from '../types';

const hours = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const teens = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const tens = ['twenty', 'thirty', 'forty', 'fifty'];
const digits = hours.slice(0, 9).join('|');
const hour = `(?:[0-9０-９]{1,2}|${hours.join('|')})`;
const minute = `(?:[0-9０-９]{2}|(?:oh|zero)[ -]+(?:${digits})|${teens.join('|')}|(?:${tens.join('|')})(?:[ -]+(?:${digits}))?)`;
const period = String.raw`[ap](?:\.\s*)?m\.?`;
const namedTime = String.raw`(?:noon|midnight)`;
const clock = new RegExp(
  `(?<![\\p{L}\\p{N}\\p{Sc}_:])(?:` +
  `(?<named>${namedTime})|(?<hour>${hour})(?:(?:[:：](?<written>[0-9０-９]{2}))|` +
  `(?:[ -]+(?<spoken>${minute})))?(?:\\s*(?<period>${period}|o['’]clock)|\\s+in the (?<part>morning|afternoon|evening))?` +
  `)(?![\\p{L}\\p{N}_:]|[.,][0-9０-９])`, 'giu',
);
const timeLead = /\b(?:at|by|before|after|until|around)(?:\s+(?:about|around|nearly|roughly|exactly))?\s*$/iu;
const countLead = /\b(?:cap(?:s|ped)?|limit(?:s|ed)?|top(?:s|ped)? out|count(?:s|ed)?|total(?:s|led)?|pric(?:e|ed|es)|valu(?:e|ed|es)|rat(?:e|ed|es)|cost(?:s|ing)?|weigh(?:s|ed)?|set|stay(?:s|ed)?|at least|at most)(?:\s+\w+){0,2}\s*(?:at|by|around)\s*$/iu;
const quantityTail = /^\s*(?:percent|per cent|%|\p{Sc}|dollars?|euros?|pounds?|yen|(?:kilo)?grams?|kg|lb|miles?|(?:kilo)?meters?|kilometres?|(?:milli)?lit[er]{2}s?|copies|people|guests?|units?|attendees?|seats?|items?|hours?|minutes?|seconds?|days?|weeks?|months?|years?|higher|lower|more|fewer|less|times?|billion|million|thousand)\b/iu;
const standaloneLead = /^(?:(?:no|yes|yeah|right|actually|sorry)[,\s]+)?\s*$/iu;
const standaloneTail = /^\s*[.!?,;]*\s*$/u;
const suffix = /^\s*(?:[.!?,;]|$|sharp\b|(?:tomorrow|today|tonight|instead|and|or|if|because|before|after|with|on|every|near|inside|outside|by)\b)/iu;

function cardinal(token: string): number {
  const normalized = token.toLowerCase().normalize('NFKC');
  if (/^\d+$/u.test(normalized)) return Number(normalized);
  const [first, next] = normalized.split(/[ -]+/u);
  const unit = hours.indexOf(first);
  if (unit !== -1) return unit + 1;
  if (first === 'oh' || first === 'zero') return hours.indexOf(next) + 1;
  const teen = teens.indexOf(first);
  if (teen !== -1) return 10 + teen;
  const ten = tens.indexOf(first);
  return (ten + 2) * 10 + (next ? hours.indexOf(next) + 1 : 0);
}

export function englishClockTimes(text: string, bareHour = false): ClockMatch[] {
  const result: ClockMatch[] = [];
  for (const match of text.matchAll(clock)) {
    const { named, hour: hourText, written, spoken, period: rawPeriod, part } = match.groups!;
    const before = text.slice(0, match.index);
    const after = text.slice(match.index + match[0].length);
    const meridiem = rawPeriod?.toLowerCase().match(/^[ap]/u)?.[0] ?? (part ? /^morning$/iu.test(part) ? 'a' : 'p' : undefined);
    const explicit = Boolean(named || rawPeriod || part || written);
    const timed = timeLead.test(before) && !countLead.test(before) && suffix.test(after);
    const standalone = bareHour && standaloneLead.test(before) && standaloneTail.test(after);
    if (!explicit && (quantityTail.test(after) || (!spoken && !timed && !standalone))) continue;
    const hourValue = named ? /^noon$/iu.test(named) ? 12 : 0 : cardinal(hourText);
    const minuteValue = written || spoken ? cardinal(written ?? spoken) : 0;
    const fullHour = Boolean(written && !meridiem);
    if (hourValue > (fullHour ? 23 : 12) || (!fullHour && !named && hourValue === 0) || minuteValue > 59) continue;
    const normalizedHour = meridiem ? hourValue % 12 + (meridiem === 'p' ? 12 : 0) : hourValue;
    result.push({
      value: `${String(normalizedHour).padStart(2, '0')}:${String(minuteValue).padStart(2, '0')}`,
      index: match.index, evidence: match[0], explicitPeriod: Boolean(meridiem || named || (fullHour && hourValue > 12)),
    });
  }
  return result;
}
