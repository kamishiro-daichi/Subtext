import { describe, expect, it } from 'vitest';
import { checkedRestatement, isPlain, plainLine } from './plain';
import { understand } from './understand';

const plainRead = (text: string) => understand(text, 'en', 'en');

describe('plain English mode', () => {
  it('is on only when an English speaker is read in English', () => {
    expect(isPlain('en', 'en')).toBe(true);
    expect(isPlain('en', 'ja')).toBe(false);
    expect(isPlain('ja', 'en')).toBe(false);
  });

  it('says what a question does and what each reply does, with no translation', () => {
    const insight = plainRead('Are you free on Friday?');
    expect(insight.act).toBe('question');
    expect(insight.plain).toBe('They’re asking you a question. Remember: Friday.');
    expect(insight.replies.map(({ say, means }) => [say, means])).toEqual([
      ['Yes, I am.', 'Says yes.'],
      ['No, I’m not.', 'Politely says no.'],
    ]);
  });

  it('reads a request back with its day and a correction, in plain words', () => {
    const insight = plainRead('Could you come at 3, actually make it 3:30?');
    expect(insight.plain).toBe('They’re asking you to do something. Remember: 3:30 (not 3).');
    const readback = insight.replies.find(({ keep }) => keep);
    expect(readback).toMatchObject({ say: 'Just to check: 3:30, not 3, right?', means: 'Checks that you heard it right.' });
  });

  it('keeps the meaning of an unusual "No": it is a yes', () => {
    const insight = plainRead('Do you mind if I sit here?');
    expect(insight.replies[0]).toMatchObject({ say: 'No, I don’t mind. Go ahead.', means: 'In English, “No” here means you are fine with it.' });
  });

  it('marks a reply that has a blank for the listener to fill', () => {
    const insight = plainRead('Where are you from?');
    expect(insight.replies[0]?.means).toBe('Answers the question. Fill in the blank.');
  });

  it('explains an expression in plain words and offers a line that checks it', () => {
    const insight = plainRead('That sounds a bit pricey for me, honestly.');
    expect(insight.note?.usually).toBe('that costs more than I want to spend');
    expect(insight.replies.some(({ means }) => means === 'Checks what they mean.')).toBe(true);
  });

  it('has no plain line for a statement with nothing to remember', () => {
    expect(plainRead('It was a long week.').plain).toBeNull();
    expect(plainRead('I think they were there.').act).toBe('statement');
    expect(plainRead('').plain).toBeNull();
  });

  it('is not set for a translation', () => {
    expect(understand('Are you free on Friday?', 'en', 'ja').plain).toBeNull();
  });
});

describe('plainLine', () => {
  it('names the act, then what to remember', () => {
    expect(plainLine('invite', { facts: ['Friday', '7 pm'], was: [] })).toBe('They’re inviting you. Remember: Friday, 7 pm.');
    expect(plainLine('social', { facts: [], was: [] })).toBe('A friendly phrase. A short reply is enough.');
  });
});

describe('a model’s plain restatement', () => {
  const heard = 'The meeting moved to 3:30 pm on Friday, room 402.';

  it('is kept when it keeps exactly the same figures', () => {
    expect(checkedRestatement('The meeting is now at 3:30 pm on Friday, in room 402.', heard)).toBe('The meeting is now at 3:30 pm on Friday, in room 402.');
  });

  it('is dropped when it adds or drops a figure, or is long or empty', () => {
    expect(checkedRestatement('The meeting is now at 4 pm on Friday, in room 402.', heard)).toBeNull();
    expect(checkedRestatement('The meeting moved to Friday in room 402.', heard)).toBeNull();
    expect(checkedRestatement('The meeting moved to 3:30 pm on Friday, room 402, at 5.', heard)).toBeNull();
    expect(checkedRestatement(`${'It moved. '.repeat(30)}3:30 402`, heard)).toBeNull();
    expect(checkedRestatement('   ', heard)).toBeNull();
  });
});
