import { describe, expect, it } from 'vitest';
import { applyPins, extractDate, extractPins, normalizeNumbers } from '..';

const now = new Date(2026, 10, 18, 12);
const context = { now, ownName: 'Mika', registeredNames: ['Avery'] };
const kinds = (text: string) => extractPins(text, 'en', context).map((pin) => pin.kind);

describe('English pin rules', () => {
  it('finds an addressed question, request, deadline and name without punctuation', () => {
    const pins = extractPins('Mika could you send the estimate by next Friday', 'en', context);
    expect(pins).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'request', who: 'Mika', what: 'send the estimate', due: '2026-11-27' }),
      expect.objectContaining({ kind: 'deadline', due: '2026-11-27', dueText: 'next Friday' }),
      expect.objectContaining({ kind: 'name', who: 'Mika', evidence: 'Mika' }),
      expect.objectContaining({ kind: 'question_to_me', who: 'Mika', uncertain: false }),
    ]));
  });

  it('uses titles or registered names, and marks an ambiguous question', () => {
    expect(kinds('Dr. Chen shared it with Avery')).toEqual(['name', 'name']);
    expect(kinds('Jordan shared it with the group')).toEqual([]);
    expect(kinds('Avery what do you think')).toEqual(['name']);
    expect(extractPins('What do you think', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'question_to_me', uncertain: true, confidence: expect.any(Number) }),
    ]);
  });

  it('scopes the negation to the nearest predicate and preserves the condition', () => {
    expect(extractPins('Do not ship unless Legal approves', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'request', negated: true, negationText: 'Do not ship' }),
      expect.objectContaining({ kind: 'condition', condition: 'unless Legal approves' }),
    ]);
    expect(extractPins('We can’t attend on Monday', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'condition', negated: true, condition: 'can’t attend', what: 'attend' }),
    ]);
    expect(kinds('We need approval no later than EOD')).toEqual(['deadline']);
  });

  it('normalizes spoken and written quantities without classifying past deadlines', () => {
    expect(normalizeNumbers('1,250.50, three million, twenty five percent and 2x', 'en')).toEqual([1250.5, 3_000_000, 0.25, 2]);
    expect(normalizeNumbers('negative two point five and $6k', 'en')).toEqual([-2.5, 6_000]);
    expect(kinds('The quote was submitted by Friday')).toEqual([]);
    expect(kinds('The person stood by the door')).toEqual([]);
  });

  it('resolves deadlines across month and year boundaries', () => {
    const end = new Date(2026, 11, 31, 23);
    expect(extractDate('EOD', 'en', end)?.value).toBe('2026-12-31');
    expect(extractDate('tomorrow', 'en', end)?.value).toBe('2027-01-01');
    expect(extractDate('end of the month', 'en', new Date(2028, 1, 2))?.value).toBe('2028-02-29');
    expect(extractDate('by December 3', 'en', end)?.value).toBe('2027-12-03');
    expect(extractDate('2026-02-29', 'en', end)).toBeUndefined();
  });

  it('rewrites the matching slot for thirty seconds and preserves unrelated rows', () => {
    const initial = applyPins([], extractPins('Mika could you send the draft by next Friday', 'en', context), 0);
    const withNumber = applyPins(initial, extractPins('The cap is $5k', 'en', context), 15_000);
    const correction = extractPins('Actually, make that Thursday', 'en', context);
    const corrected = applyPins(withNumber, correction, 30_000);
    expect(corrected).toHaveLength(2);
    expect(corrected.find((pin) => pin.kind === 'question_to_me')).toMatchObject({
      id: initial[0].id, due: '2026-11-26', dueText: 'Thursday', previous: 'next Friday', revisedAt: 30_000,
    });
    expect(corrected.find((pin) => pin.kind === 'number')).toBe(withNumber.find((pin) => pin.kind === 'number'));
    const expired = applyPins(withNumber, correction, 30_001);
    expect(expired.find((pin) => pin.kind === 'question_to_me')?.due).toBe('2026-11-27');
    expect(expired.at(-1)?.kind).toBe('correction');
  });

  it('skips an opening discourse marker without a replacement and retains both sides when stated', () => {
    expect(kinds('I mean the staging server')).toEqual([]);
    expect(kinds('no okay')).toEqual([]);
    expect(extractPins('wait no the review is on thursday not wednesday', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'correction', due: '2026-11-19', dueText: 'thursday', previous: 'wednesday' }),
    ]);
    expect(extractPins('not thursday friday', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'correction', due: '2026-11-20', previous: 'thursday' }),
    ]);
  });

  it('separates indirect requests, action negation and genuine conditions', () => {
    expect(extractPins('um would you mind pulling the report by noon', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'request', what: 'pull the report' }),
      expect.objectContaining({ kind: 'deadline', dueText: 'by noon', due: undefined }),
    ]);
    expect(kinds("It'd be helpful if you could print the ballot")).toEqual(['request']);
    expect(kinds('If you want my advice, the old route was easier')).toEqual([]);
    expect(kinds("Don't forget to carry the spare key")).toEqual(['request']);
    expect(extractPins('um do not publish the result', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'request', what: 'do not publish the result', negationText: 'do not publish' }),
    ]);
    expect(extractPins('Hold off on printing until the dates are confirmed', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'request', what: 'Hold off on printing until the dates are confirmed' }),
      expect.objectContaining({ kind: 'condition', condition: 'until the dates are confirmed' }),
    ]);
  });

  it('keeps full name evidence and separates schedule and metadata from true figures', () => {
    expect(extractPins('Mr. John Smith will host the drill', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'name', who: 'Mr. John Smith' }),
    ]);
    expect(extractPins('The return is due by the twenty-first of November', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'deadline', due: '2026-11-21' }),
    ]);
    expect(extractPins('The roster is due EOD Thu', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'deadline', due: '2026-11-19', dueText: 'EOD Thu' }),
    ]);
    expect(kinds('The contact is (202) 555-0142')).toEqual([]);
    expect(kinds('Ticket ID is 5429 and version four point two is ready')).toEqual([]);
    expect(kinds('Testing began in 2024')).toEqual([]);
    expect(normalizeNumbers('one and a half hours, two and a half minutes', 'en')).toEqual([1.5, 2.5]);
  });

  it('revises the latest matching slot when a request carries the only new deadline', () => {
    const first = applyPins([], extractPins('The contract is due by Friday', 'en', context), 0);
    const next = applyPins(first, [{ kind: 'request', evidence: 'Send the estimate Monday', what: 'Send the estimate', due: '2026-11-23', dueText: 'Monday', confidence: 0.8 }], 5_000);
    const updated = applyPins(next, extractPins('Actually Tuesday', 'en', context), 7_000);
    expect(updated[0]).toBe(first[0]);
    expect(updated[1]).toMatchObject({ due: '2026-11-24', previous: 'Monday' });
  });

  it('gives simultaneous finals distinct row IDs', () => {
    const first = applyPins([], extractPins('The limit is 15 percent', 'en'), 0);
    const second = applyPins(first, extractPins('Could you read the release notes', 'en'), 0);
    expect(new Set(second.map((pin) => pin.id)).size).toBe(second.length);
  });

  it('keeps identifiers out of quantity extraction without losing neighboring amounts', () => {
    expect(kinds('Room 31 uses gate 14 and slide 2')).toEqual([]);
    expect(kinds('The badge number ends in 7814')).toEqual([]);
    expect(normalizeNumbers('Q3 needs 50 copies, ship them to 7B', 'en')).toEqual([50]);
    expect(normalizeNumbers('The orders total $3B, 8k euros and 25k users', 'en'))
      .toEqual([3_000_000_000, 8_000, 25_000]);
    expect(normalizeNumbers('The import ends in 15 minutes', 'en')).toEqual([15]);
    expect(normalizeNumbers('The allowances are ¥7B and ₹5M', 'en')).toEqual([7_000_000_000, 5_000_000]);
    expect(normalizeNumbers('Move 8kg from rack 8KG2', 'en')).toEqual([8]);
    expect(normalizeNumbers('The rate is 4x; use room 3x', 'en')).toEqual([4]);
  });

  it('keeps only the replacement signal in typed repairs across speech and writing', () => {
    expect(extractPins('i said forty i meant sixty', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'correction', previous: 'forty', numbers: [60] }),
    ]);
    expect(extractPins("it's not thirty it's twelve", 'en', context)).toEqual([
      expect.objectContaining({ kind: 'correction', previous: 'thirty', numbers: [12] }),
    ]);
    expect(extractPins('The site has 40k users, sorry, 55k users.', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'correction', previous: '40k', numbers: [55000] }),
    ]);
    expect(extractPins('The studio is M3, scratch that, M7', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'correction', previous: 'M3', what: 'M7' }),
    ]);
    expect(extractPins('Dr. Vale, sorry, Dr. Yu takes the file.', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'name', who: 'Dr. Yu' }),
      expect.objectContaining({ kind: 'correction', previous: 'Dr. Vale', who: 'Dr. Yu' }),
    ]);
    expect(extractPins('The label is 8KG2, sorry, 8KG4', 'en', context)).toEqual([
      expect.objectContaining({ kind: 'correction', previous: '8KG2', what: '8KG4' }),
    ]);
    expect(kinds('The room is F3, sorry, next Tuesday')).toEqual([]);
  });

  it('reads request frames and negative subjects without extra conditions or figures', () => {
    expect(kinds("I'd appreciate it if someone could get the key")).toEqual(['request']);
    expect(kinds('Remember to close the notice board')).toEqual(['request']);
    expect(kinds('I remember to check every day')).toEqual([]);
    expect(kinds("I'd like you to print the labels")).toEqual(['request']);
    expect(kinds('Do you mind checking the queue?')).toEqual(['request']);
    for (const sentence of ['Nobody runs the tests', 'No one left the office', 'None of us can open the gate']) {
      expect(extractPins(sentence, 'en', context)).toEqual([
        expect.objectContaining({kind: 'condition', negated: true}),
      ]);
    }
  });
});
