import { extractClockTimes, extractDate, extractPins, normalizeNumbers } from '../rules';
import type { PracticeQuestion } from './script';

function words(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/gu, ' ').trim();
}

function containsWord(text: string, phrase: string): boolean {
  return Boolean(phrase) && (' ' + text + ' ').includes(' ' + phrase + ' ');
}

function labels(text: string): Set<string> {
  const tokens = words(text).split(' ');
  const found = new Set(tokens.filter((token) => /^(?:\d+[a-z]|[a-z]\d+)$/u.test(token)));
  for (let index = 0; index + 1 < tokens.length; index += 1) {
    const left = tokens[index];
    const right = tokens[index + 1];
    if (/^[a-z]$/u.test(right)) {
      const value = normalizeNumbers(left, 'en')[0];
      if (Number.isInteger(value) && value >= 0) found.add(String(value) + right);
    }
    if (/^[a-z]$/u.test(left)) {
      const value = normalizeNumbers(right, 'en')[0];
      if (Number.isInteger(value) && value >= 0) found.add(left + String(value));
    }
  }
  return found;
}

function sameAmount(actual: number, expected: number, option: string): boolean {
  return actual === expected || (/percent|%/iu.test(option) && actual / 100 === expected);
}

/** Returns an option index only when the spoken words support one choice. */
export function matchPracticeAnswer(spoken: string, question: PracticeQuestion, now = new Date()): number | undefined {
  const answerWords = words(spoken);
  if (!answerWords || /^(?:no|not)\b/u.test(answerWords) || extractPins(spoken, 'en', { now }).some((pin) => pin.negated)) return undefined;
  const clockAnswers = question.accept.words ?? [];
  if (clockAnswers.some((answer) => /^\d{1,2}:\d{2}$/u.test(answer))) {
    const times = extractClockTimes(spoken, 'en', { bareHour: true });
    if (times.length === 1) {
      const at = times[0];
      const matches = question.options.flatMap((option, index) => {
        const expected = extractClockTimes(option, 'en', { bareHour: true })[0];
        return expected?.value === at.value ? [index] : [];
      });
      return matches.length === 1 ? matches[0] : undefined;
    }
    if (!times.length && clockAnswers.some((answer) => answerWords === words(answer))) return question.answer;
    return undefined;
  }
  const amounts = normalizeNumbers(spoken, 'en');
  const answerLabels = labels(spoken);
  const answerDate = extractDate(spoken, 'en', now, true)?.value;
  const namedDates = question.options.filter((option) => extractDate(option, 'en', now, true)?.evidence === option &&
    containsWord(answerWords, words(option)));
  if (namedDates.length > 1) return undefined;
  const matches = question.options.flatMap((option, index) => {
    const optionWords = words(option);
    const optionDate = extractDate(option, 'en', now, true);
    const optionAmounts = normalizeNumbers(option, 'en');
    const optionLabels = labels(option);
    let match: boolean;
    if (optionLabels.size) {
      match = [...optionLabels].some((label) => answerLabels.has(label));
    } else if (optionDate?.evidence === option && optionDate.value) {
      match = answerDate === optionDate.value;
    } else if (optionAmounts.length === 1) {
      match = amounts.length === 1 && sameAmount(amounts[0], optionAmounts[0], option);
    } else {
      match = containsWord(answerWords, optionWords.replace(/^(?:the|a|an) /u, ''));
    }
    return match ? [index] : [];
  });
  if (matches.length === 1) return matches[0];
  if (matches.length > 1 || amounts.length > 1 || answerLabels.size > 1) return undefined;

  const { numbers, words: acceptedWords, labels: acceptedLabels } = question.accept;
  const numberMatches = amounts.length === 1 && numbers?.includes(amounts[0]);
  const wordMatches = acceptedWords?.some((word) => containsWord(answerWords, words(word)));
  const labelMatches = acceptedLabels?.some((label) => answerLabels.has(words(label)));
  return numberMatches || wordMatches || labelMatches ? question.answer : undefined;
}
