// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { MeetingSession } from '../meeting';
import type { RowHelp } from './model-help';
import { glanceType, renderGlanceCard, selectGlanceCards } from './glance-cards';

describe('what is visible at a glance', () => {
  it('ranks a recent correction, a task, then money and expires the change after one minute', () => {
    let now = Date.UTC(2026, 10, 23);
    const session = new MeetingSession('en', { now: () => now });
    const hear = (text: string) => { now += 2000; session.ingest(text); };
    hear('We meet at 7:00 p.m.');
    hear('Actually, make that 7:30 p.m.');
    hear('The cost is $25 per person.');
    hear('Please pick up the cake.');
    hear('The projector has 45 seats.');
    const selected = () => selectGlanceCards(session.pins, 'en', 'en', now);
    expect(selected().map((c) => c.kind)).toEqual(['changed', 'asked', 'money']);
    expect(selected()[0]).toMatchObject({ value: '7:30 p.m.', previous: '7:00 p.m.' });
    expect(selected()[2].value).toBe('$25');
    now += 60_001;
    expect(selected().map((c) => c.kind)).toEqual(['asked', 'money', 'time']);
  });

  it('shows a dictionary phrase only with H2 or more and omits unrelated requests', () => {
    const at = Date.now();
    const spoken = "It's getting late.";
    const rows = [
      { at, id: 'phrase', kind: 'words' as const, text: spoken },
      { at, id: 'other', kind: 'request' as const, evidence: 'Mika, please call Sam.', who: 'Mika', what: 'call Sam', confidence: 1 },
    ];
    const help = (level: 0 | 1 | 2 | 3) => () => ({ decision: { level }, glosses: [] }) as unknown as RowHelp;
    expect(selectGlanceCards(rows, 'en', 'ja', at, help(1), 'Alex')).toEqual([]);
    const cards = selectGlanceCards(rows, 'en', 'ja', at, help(2), 'Alex');
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ kind: 'phrase', value: expect.any(String), label: 'よくある意味' });
    expect(cards[0].value).not.toBe(spoken);
  });
});

it.each([
  ['en', 'The parking charge is 25 dollars.', '25 dollars'],
  ['en', 'A ticket costs 12 euros.', '12 euros'],
  ['ja', '料金は二千円です。', '二千円'],
  ['ja', '会費は五十ドルです。', '五十ドル'],
  ['ja', '送料に七ユーロかかります。', '七ユーロ'],
] as const)('keeps currency attached to the figure for %s %s', (language, words, amount) => {
  const session = new MeetingSession(language);
  session.ingest(words);
  expect(selectGlanceCards(session.pins, language, language, Date.now())[0]).toMatchObject({ kind: 'money', value: amount });
});

describe('glance type', () => {
  it('sets figures at glance size and words at glance-text size, as the GlanceCard spec says', () => {
    expect(glanceType({ kind: 'time', value: '7:30 p.m.' })).toBe('figure');
    expect(glanceType({ kind: 'money', value: '$25' })).toBe('figure');
    expect(glanceType({ kind: 'asked', value: 'pick up the cake' })).toBe('words');
    expect(glanceType({ kind: 'phrase', value: 'Probably not coming.' })).toBe('words');
    expect(glanceType({ kind: 'changed', value: 'next Thursday' })).toBe('figure');
    expect(glanceType({ kind: 'changed', value: 'only if the budget stays under 240 dollars' })).toBe('words');
    expect(glanceType({ kind: 'changed', value: '金曜まで' })).toBe('figure');
    expect(glanceType({ kind: 'changed', value: '予算が二万円以内なら' })).toBe('words');
    const card = renderGlanceCard({ id: 'a', kind: 'asked', label: 'For you', value: 'What do you think about the API quota?' }, 'en');
    expect(card.querySelector<HTMLElement>('.glance-value')?.dataset.type).toBe('words');
  });
});
