import { expect, it } from 'vitest';
import { lookupTerm } from '../dict';
import { practiceMessages } from '../i18n/practice';
import { checkpointReason, formatPracticeFacts, type PracticeAnswer } from './feedback';
import { practiceScripts, practiceSource } from './script';
import type { Dimension } from '../model/loads';

const questions = Object.values(practiceScripts).flatMap(script =>
  [...script.rounds, ...script.variants].flatMap(round => round.questions));

function answer(id: string, choice: number | null, dimension: Dimension, captioned = false): PracticeAnswer {
  const question = questions.find(item => item.id === id)!;
  return { question, choice, dimension, captioned, outcome: choice === question.answer ? 'caught' : 'missed', diagnostic: false };
}

it('keeps followed kinds and names one item to look at, without counts (rule 19)', () => {
  const answers = [
    answer('e1-q1', 1, 'changes'), answer('e3a-q1', 0, 'changes'), answer('e1-q2', 2, 'figures'),
    answer('e3b-q2', 1, 'logic'), answer('r3b-q2', 1, 'words'),
  ];
  expect(formatPracticeFacts(answers, 'en')).toEqual([
    'One to look at: You chose “The deck”. It was “The action items”.',
  ]);
});

it('explains a literal reading once, in either language', () => {
  const answers = [answer('e2-q1', 1, 'words'), answer('e2-q2', 1, 'words')];
  expect(formatPracticeFacts(answers, 'en')).toEqual([
    'One to look at: You took “a bit pricey for me” literally. It usually means “He would rather go somewhere cheaper”.',
  ]);
  expect(formatPracticeFacts(answers, 'ja')).toEqual([
    '見ておきたい一つ：「a bit pricey for me」を文字どおりに受け取りました。ふつうは「He would rather go somewhere cheaper」という意味です。',
  ]);
});

it('lists followed kinds first and never counts unsure or captioned answers', () => {
  const answers = [
    answer('e1-q1', null, 'changes'), answer('e3a-q1', 0, 'changes'), answer('e1-q2', 0, 'figures'),
    answer('e2-q1', 1, 'words', true), answer('e2-q2', null, 'words'),
  ];
  const facts = formatPracticeFacts(answers, 'en');
  expect(facts[0]).toBe('Figures: followed.');
  expect(facts.at(-1)).toMatch(/^One to look at: /);
  expect(facts.join(' ')).not.toMatch(/\d+ of \d+|captions|not sure/i);
});

const expectedReasons: Record<string, keyof typeof practiceMessages.en | 'phrase'> = {
  'r1-q1': 'becauseNumber', 'r1-q2': 'becauseDeadline', 'r2-q1': 'becauseCondition', 'r2-q2': 'becauseCorrection',
  'r3a-q1': 'becauseCorrection', 'r3a-q2': 'becauseTimeChange', 'r3b-q1': 'becauseCondition', 'r3b-q2': 'becauseItem',
  'e1-q1': 'becauseTimeChange', 'e1-q2': 'becauseNumber', 'e2-q1': 'phrase', 'e2-q2': 'phrase',
  'e3a-q1': 'becauseTimeChange', 'e3a-q2': 'becauseTimeChange', 'e3b-q1': 'phrase', 'e3b-q2': 'becauseCondition',
};
it.each(questions)('explains the fixed target of $id in either language', (question) => {
  const kind = expectedReasons[question.id];
  for (const lang of ['en', 'ja'] as const) {
    const reason = checkpointReason(question, lang);
    if (kind === 'phrase') {
      const phrase = lookupTerm(practiceSource(question.target)!.line.phrases![0], 'en')!;
      expect(reason).toContain(phrase.term);
      expect(reason).toContain(lang === 'ja' ? phrase.ja : phrase.gloss);
    } else expect(reason).toBe(practiceMessages[lang][kind]);
  }
});
