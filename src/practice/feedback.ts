import { lookupTerm } from '../dict';
import type { Language } from '../i18n';
import { practiceMessages } from '../i18n/practice';
import { DIMENSIONS, type Dimension } from '../model/loads';
import { practiceSource, type PracticeQuestion } from './script';

/** Fixed script options only. The selected index lives until the practice ends. */
export interface PracticeAnswer {
  question: PracticeQuestion;
  choice: number | null;
  dimension?: Dimension;
  outcome: 'caught' | 'missed';
  diagnostic: boolean;
  captioned: boolean;
}

export const diagnosticDimensions: Readonly<Record<string, Dimension | undefined>> = {
  kept_old_value: 'changes', other_figure: 'figures', other_condition: 'logic',
  other_item: 'words', took_literally: 'words',
};

/** Explain the question against its fixed target, including when the user had no model or captions. */
export function checkpointReason(question: PracticeQuestion, lang: Language): string {
  const t = practiceMessages[lang];
  const line = practiceSource(question.target)?.line;
  const phrase = line?.phrases?.[0];
  const entry = phrase && lookupTerm(phrase, 'en');
  if (entry) {
    return t.becausePhrase.replace('{term}', entry.term)
      .replace('{gloss}', lang === 'ja' ? entry.ja ?? entry.gloss : entry.gloss);
  }
  if (question.errors?.includes('other_condition')) return t.becauseCondition;
  if (question.errors?.includes('kept_old_value') && /\b(?:sorry|actually)\b/i.test(line?.text ?? '')) {
    return /\b(?:when|what time)\b/i.test(question.question) ? t.becauseTimeChange : t.becauseCorrection;
  }
  if (question.accept.numbers?.length) return t.becauseNumber;
  if (/^when\b/i.test(question.question)) return t.becauseDeadline;
  return t.becauseItem;
}

export function answerExplanation({ question, choice }: PracticeAnswer, lang: Language): string {
  if (choice === null || choice === question.answer) return '';
  const t = practiceMessages[lang];
  const chosen = question.options[choice];
  const correct = question.options[question.answer];
  const tag = question.errors?.[choice];
  const phrase = practiceSource(question.target)?.line.phrases?.[0];
  let template = t.wrongItem;
  if (tag === 'kept_old_value') template = t.oldValue;
  if (tag === 'other_figure') template = t.wrongFigure;
  if (tag === 'other_condition') template = t.wrongCondition;
  if (tag === 'took_literally' && phrase) template = t.literalPhrase;
  return template.replace('{chosen}', chosen).replace('{correct}', correct).replace('{phrase}', phrase ?? '');
}

export function formatPracticeFacts(answers: readonly PracticeAnswer[], lang: Language): string[] {
  // AGENTS rule 19: no counts and no list of misses. Followed kinds stay; at most one item to look at.
  const t = practiceMessages[lang];
  const kinds: Record<Dimension, string> = {
    words: t.dimensionWords, figures: t.dimensionFigures, logic: t.dimensionLogic,
    changes: t.dimensionChanges, pace: t.dimensionPace,
  };
  const lines: string[] = [];
  let toLookAt: PracticeAnswer | undefined;
  for (const dimension of DIMENSIONS) {
    const group = answers.filter(answer => answer.dimension === dimension);
    if (!group.length) continue;
    const missed = group.find(({choice, outcome}) => choice !== null && outcome === 'missed');
    if (missed) toLookAt ??= missed;
    else if (group.every(({choice}) => choice !== null)) lines.push(t.kindFollowed.replace('{kind}', kinds[dimension]));
  }
  if (toLookAt) lines.push(t.oneToLookAt.replace('{explanation}', answerExplanation(toLookAt, lang)));
  return lines;
}
