import { describe, expect, it } from 'vitest';
import { checkedReplies, mergeReplies } from './replies';
import type { Reply } from './types';
import { understand } from './understand';

const plain = (text: string) => text.replaceAll('’', '\'');
const says = (text: string, from: 'en' | 'ja' = 'en', to: 'en' | 'ja' | 'es' = from === 'en' ? 'ja' : 'en') =>
  understand(text, from, to).replies.map(({ say }) => plain(say));

describe('what was said, without a model', () => {
  it.each([
    ['Are you free on Friday', 'question', ['Yes, I am.', 'No, I\'m not.']],
    ['do you have a reservation', 'question', ['Yes, I do.', 'No, I don\'t.']],
    ['have you been here before', 'question', ['Yes, I have.', 'No, I haven\'t.']],
    ['is this seat taken', 'question', ['Yes, it is.', 'No, it isn\'t.']],
    ['hi how are you', 'social', ['I\'m good, thank you. And you?']],
    ['Hello', 'social', ['Hello! How are you?']],
    ['thanks a lot', 'social', ['You\'re welcome.']],
    ['sorry about that', 'social', ['That\'s okay. No problem.']],
    ['nice to meet you', 'social', ['Nice to meet you too.']],
    ['see you tomorrow', 'social', ['Thank you. You too!']],
    ['where are you from', 'question', ['I\'m from …']],
    ['what is your name', 'question', ['My name is …']],
    ['what do you study', 'question', ['I\'m studying …', 'I work as …']],
    ['so what do you think about that', 'question', ['I think …', 'Sorry, I\'m not sure yet.']],
    ['what time works for you', 'question', ['What time is good for you?', 'Sorry, I\'m not sure yet. Can I tell you later?']],
    ['what time is it', 'question', ['It\'s about …']],
    ['why did you choose this course', 'question', ['Because …', 'Sorry, what do you mean?']],
    ['for here or to go', 'question', ['For here, please.', 'To go, please.']],
    ['will that be cash or card', 'question', ['Card, please.', 'Cash, please.']],
    ['what can I get you', 'question', ['I\'d like …, please.', 'Could I have a little more time?']],
    ['anything else', 'question', ['That\'s all, thank you.', 'Yes, one more thing.']],
    ['any questions', 'check', ['Yes, I have a question.', 'No questions. Thank you.']],
    ['does that make sense', 'check', ['Yes, I understand.', 'Sorry, I didn\'t understand. Could you explain again?']],
    ['can I see your student ID', 'request', ['Sure, here you go.', 'Sorry, I don\'t have it with me.']],
    ['do you mind if I sit here', 'request', ['No, I don\'t mind. Go ahead.', 'Sorry, I\'d rather you didn\'t.']],
    ['would you like some water', 'offer', ['Yes, please. Thank you.', 'No, thank you.']],
    ['do you want to get lunch tomorrow', 'invite', ['Sure, that sounds good.', 'Thank you, but I can\'t this time.', 'Can I tell you later?']],
    ['how about Thursday', 'invite', ['That works for me.', 'Sorry, that doesn\'t work for me.', 'Is there another option?']],
    ['please fill out this form', 'instruction', ['Okay, I\'ll do that.', 'Could you show me how?', 'Sorry, I can\'t do that.']],
    ['let me know if you need anything', 'offer', ['Thank you, that helps.', 'Thank you. I\'ll ask if I need help.']],
  ] as const)('%s', (text, act, replies) => {
    const insight = understand(text, 'en', 'ja');
    expect(insight.act).toBe(act);
    expect(says(text)).toEqual(replies);
  });

  it('asks for a request, with its day read back instead of a vague "tell me more"', () => {
    const insight = understand('could you send me the report by Friday', 'en', 'ja');
    expect(insight.act).toBe('request');
    expect(insight.replies.map(({ kind }) => kind)).toEqual(['accept', 'decline', 'ask']);
    expect(insight.replies[2]).toMatchObject({ say: 'Just to check: Friday, right?', keep: true });
    expect(insight.replies[2]?.means).toBe('確認です。「Friday」で合っていますか？');
  });

  it('reads back a time said in a statement, using only the words that were said', () => {
    const insight = understand('The meeting is at three pm in room 402', 'en', 'ja');
    expect(insight.act).toBe('statement');
    expect(insight.replies).toHaveLength(1);
    expect(insight.replies[0]?.say).toMatch(/^Just to check: three pm/u);
    expect(insight.replies[0]?.say).not.toContain('402');
  });

  it('reads a corrected time back as the last one and says what it replaced', () => {
    expect(says("Let's meet at 3, actually make it 3:30")).toContain('Just to check: 3:30, not 3, right?');
    expect(says('Dinner is at 7 pm, sorry, I mean 7:30 pm')).toContain('Just to check: 7:30 pm, not 7 pm, right?');
    // Speech recognition may write full stops after a time and capital letters.
    expect(says('Let\u2019s meet at 3 pm. Actually, make it 3:30 pm.')).toContain('Just to check: 3:30 pm, not 3 pm, right?');
    expect(says('Dinner is at 7 pm. Sorry, I mean 7:30 pm.')).toContain('Just to check: 7:30 pm, not 7 pm, right?');
    // Two different times that are not a correction are both read back.
    expect(says('The class is at 9 am and the lab is at 2 pm')).toContain('Just to check: 9 am, 2 pm, right?');
  });

  it('writes a day or month with a capital when it reads it back', () => {
    expect(says('could you send me the draft by friday at 3 pm')).toContain('Just to check: Friday at 3 pm, right?');
  });

  it('reads each time, date or amount back once, in the order it was said', () => {
    expect(says('Could you send me the report by 3 pm')).toContain('Just to check: by 3 pm, right?');
    expect(says('The fee is 25 dollars and it is due Friday')).toEqual(['Just to check: 25 dollars, Friday, right?']);
  });

  it('does not take words inside a longer sentence for a question or an order', () => {
    expect(understand('I don\'t know what time it is', 'en', 'ja').replies).toEqual([]);
    expect(understand('people come here every day', 'en', 'ja').replies).toEqual([]);
    expect(understand('I want a coffee', 'en', 'ja').replies).toEqual([]);
    expect(understand('no thank you', 'en', 'ja').replies).toEqual([]);
    expect(understand('you\'re welcome', 'en', 'ja').replies).toEqual([]);
    expect(understand('turn right', 'en', 'ja').act).toBe('instruction');
  });

  it('answers the last real question when a greeting or thanks comes with it', () => {
    expect(says('hi how are you are you free on friday')).toEqual(['Yes, I am.', 'No, I\'m not.']);
    expect(says('thank you can you send me the form')).toContain('Sure, I can do that.');
    expect(understand('Excuse me, do you know where the library is', 'en', 'ja').act).toBe('question');
  });

  it('keeps the part of the line that the replies are for', () => {
    expect(understand('Hi there, are you free on Friday', 'en', 'ja').focus).toBe('are you free on Friday');
  });

  it('explains an expression and offers a line to ask, never a judgment of the speaker', () => {
    const insight = understand('Maybe another time.', 'en', 'ja');
    expect(insight.note?.phrase).toBe('Maybe another time');
    expect(insight.note?.usually).toBe('今回は遠慮したい');
    expect(insight.replies[0]).toMatchObject({ kind: 'ask', say: 'Would another day work better?', keep: true });
    expect(understand('See you soon', 'en', 'ja').note?.phrase).toBe('soon');
  });

  it('has nothing to say about an empty line, Japanese read as Japanese, or a language without replies', () => {
    expect(understand('', 'en', 'ja').replies).toEqual([]);
    expect(understand('明日は空いていますか', 'ja', 'ja').replies).toEqual([]);
    expect(understand('Are you free?', 'en', 'es').replies).toEqual([]);
  });

  it('works in the other direction for Japanese speech', () => {
    const asked = understand('明日は空いていますか', 'ja', 'en');
    expect(asked.act).toBe('question');
    expect(asked.replies.map(({ say, means }) => [say, means])).toEqual([['はい。', 'Yes.'], ['いいえ。', 'No.']]);
    expect(understand('これを書いてください。', 'ja', 'en').replies.map(({ kind }) => kind)).toEqual(['accept', 'decline', 'ask']);
    expect(understand('どこから来ましたか？', 'ja', 'en').replies.map(({ kind }) => kind)).toEqual(['decline', 'ask']);
    expect(understand('金曜の3時です', 'ja', 'en').replies[0]?.say).toBe('確認です。「金曜、3時」ですね？');
    expect(understand('ありがとうございます', 'ja', 'en').replies[0]?.means).toBe('You’re welcome.');
  });
});

const model = (kind: Reply['kind'], say: string, means = 'x'): Reply => ({ kind, say, means });

describe('a model\'s replies', () => {
  it('are dropped when they invent a time, an amount, a name or switch language', () => {
    const heard = 'Are you free on Friday at 3?';
    expect(checkedReplies([model('answer', 'Yes, I am free at 3.')], heard, 'en')).toHaveLength(1);
    expect(checkedReplies([model('answer', 'Yes, I am free at 5.')], heard, 'en')).toEqual([]);
    expect(checkedReplies([model('answer', 'I am from Japan.')], heard, 'en')).toEqual([]);
    expect(checkedReplies([model('answer', 'I am free on Friday.')], heard, 'en')).toHaveLength(1);
    expect(checkedReplies([model('answer', '金曜日は空いています。')], heard, 'en')).toEqual([]);
    expect(checkedReplies([model('answer', 'Yes.', '')], heard, 'en')).toEqual([]);
    expect(checkedReplies([model('answer', 'a'.repeat(200))], heard, 'en')).toEqual([]);
    expect(checkedReplies([model('answer', 'I am free.\nI am busy.')], heard, 'en')).toEqual([]);
  });

  it('keep blanks for the listener to fill, and are limited to three without repeats', () => {
    const list = [model('answer', 'I\'m from ...'), model('answer', 'I\'m from ...'), model('accept', 'Yes.'), model('decline', 'No.'), model('ask', 'What?')];
    expect(checkedReplies(list, 'Where are you from?', 'en').map(({ say }) => say)).toEqual(['I\'m from ...', 'Yes.', 'No.']);
  });

  it('take the place of a rule reply of the same kind, so the list does not jump', () => {
    const instant = understand('Are you free on Friday', 'en', 'ja').replies;
    const merged = mergeReplies(instant, [model('accept', 'Yes, I am free on Friday.', 'はい、金曜は空いています。')]);
    expect(merged.map(({ kind }) => kind)).toEqual(['accept', 'decline']);
    expect(merged[0]?.say).toBe('Yes, I am free on Friday.');
    expect(merged[1]?.say).toBe(instant[1]?.say);
  });

  it('fill the yes or no place when a model answers a yes/no question with "Yes, ..." or "No, ..."', () => {
    const instant = understand('Are you free on Friday', 'en', 'ja').replies;
    const merged = mergeReplies(instant, [model('answer', 'No, I am busy on Friday.', 'いいえ、金曜は忙しいです。')]);
    expect(merged.map(({ kind }) => kind)).toEqual(['accept', 'decline']);
    expect(merged[0]?.say).toBe(instant[0]?.say);
    expect(merged[1]?.say).toBe('No, I am busy on Friday.');
  });

  it('never replace a reply that reads back what was said, and are added after the rule replies', () => {
    const instant = understand('Maybe another time.', 'en', 'ja').replies;
    const merged = mergeReplies(instant, [model('ask', 'Do you mean no?'), model('answer', 'Okay, thank you.')]);
    expect(merged[0]?.say).toBe('Would another day work better?');
    expect(merged.map(({ say }) => say)).toEqual(['Would another day work better?', 'Do you mean no?', 'Okay, thank you.']);
  });
});
