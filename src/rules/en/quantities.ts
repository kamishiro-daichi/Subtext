export const englishMeasurementUnits = 'kg|mg|lb|km|cm|mm|ms|tb|gb|mb|kb|ml|dl|hz|khz|mhz|ghz|kwh';

const amountUnit = /^\s*(?:dollars?|usd|euros?|eur|pounds?|gbp|yen|jpy|users?|accounts?|people|staff|attendees?|viewers?|views?|impressions?|requests?|responses?|visits?|downloads?|subscribers?|customers?|devices?|cells?|samples?|records?|entries|units?|items?|seats?|copies|cases?|bytes?|megabytes?|gigabytes?|kb|mb|gb|milliseconds?|seconds?|minutes?|hours?|days?|times?|percent)\b/iu;
const countComparison = /^\s*(?:faster|slower|larger|smaller|greater|more|less|as\s+\p{L}+)\b/iu;
const scaleSuffix = /^[kmbx]$/iu;
const attachedMeasurement = new RegExp(`^\\d+(?:\\.\\d+)?(?:${englishMeasurementUnits})$`, 'iu');
const identifierPrefix = /(?:#|\b(?:room|gate|floor|appendix|chapter|section|page|slide|figure|table|ticket|version|extension|badge|rfc|pr|issue|id|number)(?:\s+(?:number|id|no\.?))?(?:\s+(?:is|was))?[\s:#=]*|\bends? in\s*)$/iu;
const durationPrefix = /\bends? in\s*$/iu;
const durationUnit = /^\s*(?:milliseconds?|seconds?|minutes?|hours?|days?|weeks?|months?|years?)\b/iu;

export function isEnglishQuantityMatch(match: RegExpMatchArray, text: string): boolean {
  if (match.index === undefined) return false;
  const evidence = match[0].trimEnd();
  const before = text.slice(Math.max(0, match.index - 80), match.index);
  const after = text.slice(match.index + evidence.length);
  const money = /\p{Sc}/u.test(evidence);
  if (!money && identifierPrefix.test(before) && !(durationPrefix.test(before) && durationUnit.test(after))) return false;
  if (/^one$/iu.test(match[1]) && /\bno(?:-|\s+)$/iu.test(before)) return false;

  const suffix = match[2] ?? '';
  if (!scaleSuffix.test(suffix)) return true;
  // Lowercase x is itself a multiplier unit. Uppercase X needs a comparison cue.
  return money || amountUnit.test(after) || suffix === 'x' ||
    (suffix.toLowerCase() === 'x' && countComparison.test(after));
}

/** A mixed letter/digit label can take part in a correction without becoming a quantity. */
export function englishIdentifierLabels(text: string): string[] {
  const labels: string[] = [];
  const pattern = /(?<![\p{L}\p{N}_])(?=[a-z0-9.-]{0,36}[a-z])(?=[a-z0-9.-]{0,36}\d)[a-z0-9]+(?:[.-][a-z0-9]+)*(?![\p{L}\p{N}_])/giu;
  for (const match of text.matchAll(pattern)) {
    const before = text.slice(0, match.index);
    const after = text.slice(match.index + match[0].length);
    if (attachedMeasurement.test(match[0])) continue;
    const scaled = /\d[kmbx]$/iu.test(match[0]);
    if (/\dx$/u.test(match[0]) && !identifierPrefix.test(before)) continue;
    if (scaled && (/\p{Sc}\s*$/u.test(before) || amountUnit.test(after) ||
      (/x$/iu.test(match[0]) && countComparison.test(after)))) continue;
    labels.push(match[0]);
  }
  return labels;
}
