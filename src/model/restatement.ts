import { applyPins, type Language, type LedgerPin, type Pin } from '../rules';
import { japaneseRules } from '../rules/ja';
import { joinJapaneseRepair, putJapaneseConditionFirst } from '../rules/ja/restatement';

const englishNegatives: Readonly<Record<string, string>> = {
  "can't": 'cannot', "won't": 'will not', "shan't": 'shall not', "don't": 'do not', "doesn't": 'does not',
  "didn't": 'did not', "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not',
  "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not', "shouldn't": 'should not',
  "wouldn't": 'would not', "couldn't": 'could not', "mustn't": 'must not',
};

function sentenceCase(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function plainRestatement(original: string, pins: readonly Pin[], lang: Language, row?: LedgerPin): string {
  // The ledger's correction projection carries the newly effective wording. The source stays in its disclosure.
  const corrected = row ?? (pins.some(({ kind }) => kind === 'correction')
    ? applyPins([], pins, 0, undefined, { lang, text: original }).at(-1) : undefined);
  let text = (corrected?.displayText || original).trim();
  if (lang === 'ja') {
    const pair = corrected?.displayText ? undefined : joinJapaneseRepair(original);
    const cue = pair && japaneseRules.correction(pair.joined);
    if (pair && cue?.previous && cue.current && pair.before.indexOf(cue.previous) >= 0 &&
        pair.before.indexOf(cue.previous) === pair.before.lastIndexOf(cue.previous)) {
      text = pair.before.replace(cue.previous, () => cue.current!) + pair.punctuation;
    }
    return putJapaneseConditionFirst(text, corrected?.condition ?? pins.find((pin) => pin.condition)?.condition);
  }
  if (!text) return text;

  const condition = pins.find((pin) => pin.condition && /^(?:only\s+if|if|unless|until)\b/iu.test(pin.condition))?.condition;
  if (condition) {
    const start = text.toLowerCase().lastIndexOf(condition.toLowerCase());
    const end = start + condition.length;
    const action = text.slice(0, start).trim().replace(/[,;:]$/u, '');
    const trailing = text.slice(end).trim();
    if (start > 0 && action && /^[.!?]*$/u.test(trailing) && !/[.!?]$/u.test(action)) {
      const catchText = condition.trim().replace(/[,.!?;:]+$/u, '');
      const punctuation = /[.!?]$/u.test(text) ? text.at(-1) : '.';
      const continuation = action.replace(/^(?:We|You|They|He|She|It|The|This|That|A|An|Please)\b/u,
        (first) => first.toLowerCase());
      text = sentenceCase(catchText) + ', ' + continuation + punctuation;
    }
  }
  if (pins.some((pin) => pin.negated) || row?.negated) {
    text = text.replace(/\b[a-z]+n['’]t\b/giu, (match) => {
      const expanded = englishNegatives[match.toLowerCase().replace('’', "'")];
      if (!expanded) return match;
      return /^[A-Z]/u.test(match) ? sentenceCase(expanded) : expanded;
    });
  }
  return text;
}
