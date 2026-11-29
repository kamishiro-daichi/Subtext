import { expect, it } from 'vitest';
import { matchPracticeAnswer } from './answers';
import { practiceScripts } from './script';

const now = new Date(2026, 10, 22);

it('maps spoken amounts, weekdays and dictionary aliases to their options', () => {
  const [planning, terms] = practiceScripts.work.rounds;
  expect(matchPracticeAnswer('twelve thousand dollars', planning.questions[0], now)).toBe(0);
  expect(matchPracticeAnswer('fifteen thousand', planning.questions[0], now)).toBe(1);
  expect(matchPracticeAnswer('Wednesday', planning.questions[1], now)).toBe(0);
  expect(matchPracticeAnswer('Friday', planning.questions[1], now)).toBe(2);
  expect(matchPracticeAnswer('It was signoff', terms.questions[0], now)).toBe(0);
  expect(matchPracticeAnswer('twenty-five percent', terms.questions[1], now)).toBe(1);
  expect(matchPracticeAnswer('twenty', terms.questions[1], now)).toBe(0);
});

it('compares spoken labels and refuses ambiguous or negated answers', () => {
  const room = {
    id: 'room-q', target: 'room-line', question: 'Which room?', options: ['4B', '4D', '4E'], answer: 1,
    accept: { labels: ['4D'] },
  };
  expect(matchPracticeAnswer('It is room four D', room, now)).toBe(1);
  expect(matchPracticeAnswer('The room is 4E', room, now)).toBe(2);
  expect(matchPracticeAnswer('Room 4B or 4D', room, now)).toBeUndefined();
  expect(matchPracticeAnswer('Not 4D', room, now)).toBeUndefined();
  expect(matchPracticeAnswer('I cannot remember', room, now)).toBeUndefined();
});


it('matches everyday clock options and asks for a tap when a reply names competing times', () => {
  const question = practiceScripts.everyday.rounds[0].questions[0];
  expect(matchPracticeAnswer('seven thirty', question, now)).toBe(0);
  expect(matchPracticeAnswer('7:30', question, now)).toBe(0);
  expect(matchPracticeAnswer('half past seven', question, now)).toBe(0);
  expect(matchPracticeAnswer('eight', question, now)).toBe(2);
  expect(matchPracticeAnswer('7:30 or 8:00', question, now)).toBeUndefined();
});
