import { describe, expect, it } from 'vitest';
import { applyPins, consolidateSavedPins, extractPins, type Language, type LedgerPin } from '.';

const now = new Date(2026, 10, 18, 12);

function ingest(ledger: readonly LedgerPin[], text: string, at: number, lang: Language = 'en'): LedgerPin[] {
  const names = lang === 'en' ? { ownName: 'Mika', registeredNames: ['Alex', 'Avery'] } : { ownName: '鈴木', registeredNames: ['田中'] };
  return applyPins(ledger, extractPins(text, lang, { now, ...names }), at, undefined, { text, lang });
}

describe('consolidated ledger', () => {
  it('keeps who, dates, quantities and conditions in a single request row', () => {
    const rows = ingest([], 'Avery, could you send 20 percent by Friday only if Legal approves?', 0);
    expect(rows).toEqual([expect.objectContaining({
      kind: 'request', who: 'Avery', due: '2026-11-20', numbers: [0.2], numberText: '20 percent', condition: 'only if Legal approves',
    })]);
  });

  it('uses one row for a question to the listener and omits other vocative names', () => {
    const rows = ingest([], 'Mika, what do you think about the API quota?', 0);
    expect(rows).toEqual([expect.objectContaining({ kind: 'question_to_me', who: 'Mika' })]);
    expect(ingest(rows, 'Alex, what do you think about the API quota?', 10)).toEqual(rows);
    expect(ingest(rows, 'Alex took the meeting notes', 10).map((pin) => pin.kind)).toEqual(['question_to_me', 'name']);
    expect(ingest([], '田中さんはどう思いますか', 0, 'ja')).toEqual([]);
  });

  it('revises a spoken quantity within the same row and retains the original words', () => {
    const spoken = 'Avery, could you send 20 percent of the allocation by Friday?';
    const [before] = ingest([], spoken, 0);
    expect(ingest([before], 'Actually make that 40 percent.', 500)).toEqual([expect.objectContaining({
      id: before.id, what: 'send 40 percent of the allocation', numbers: [0.4], dueText: 'Friday', numberText: '40 percent',
      previous: '20 percent', revisedAt: 500, evidence: spoken,
      displayText: spoken.replace('20 percent', '40 percent'),
    })]);
  });

  it('matches a spoken previous value to the earlier written quantity', () => {
    const first = ingest([], 'The crate holds 60 bottles.', 0);
    const second = ingest(first, 'The bin holds 41 bottles.', 250);
    const repaired = ingest(second, 'I said sixty, I meant sixteen.', 500);
    expect(repaired).toHaveLength(2);
    expect(repaired[0]).toMatchObject({ id: first[0].id, previous: '60', numbers: [16], displayText: 'The crate holds sixteen bottles.' });
    expect(repaired[1]).toBe(second[1]);
  });

  it.each([
    ['40K', '40,000'],
    ['40,000', '40K'],
  ])('preserves %s as the original quantity when the correction uses %s', (earlier, permittedAlias) => {
    const [original] = ingest([], `The site has ${earlier} users.`, 0);
    const repaired = ingest([original], `I said ${permittedAlias} users, I meant 55K users.`, 500);
    expect(repaired).toEqual([expect.objectContaining({
      id: original.id, previous: earlier, numbers: [55_000], numberText: '55K',
      displayText: 'The site has 55K users.',
    })]);
  });

  it('keeps a mismatched earlier amount and shows the correction separately', () => {
    const [original] = ingest([], 'The crate holds 39 bottles.', 0);
    const repaired = ingest([original], 'I said sixty, I meant sixteen.', 500);
    expect(repaired).toHaveLength(2);
    expect(repaired[0]).toBe(original);
    expect(repaired[1]).toMatchObject({ kind: 'correction', previous: 'sixty', numbers: [16] });
  });

  it('updates embedded quantity and date references in the condition of a revised row', () => {
    const numbers = ingest([], 'Could you send the release only if the budget reaches 20 percent?', 0);
    expect(ingest(numbers, 'Actually 30 percent', 1000)[0].condition).toBe('only if the budget reaches 30 percent');
    const dates = ingest([], 'Could you pick it up only if it arrives by Friday?', 0);
    expect(ingest(dates, 'Actually Thursday', 1000)[0].condition).toBe('only if it arrives by Thursday');
  });

  it('revises the condition attached to a request while preserving the action', () => {
    const first = ingest([], 'Could you ship the contract only if Legal approves?', 0);
    expect(ingest(first, 'Actually only if Finance approves.', 1000)).toEqual([expect.objectContaining({
      id: first[0].id, kind: 'request', condition: 'only if Finance approves', previous: 'only if Legal approves',
      what: 'ship the contract only if Finance approves', revisedAt: 1000,
    })]);
  });

  it('reads a revised numeric sibling without displaying the old amount in a legacy request', () => {
    const common = { at: 0, confidence: 0.9 };
    const rows: LedgerPin[] = [
      { ...common, id: '0:0:0', kind: 'request', evidence: 'Could you send 20 percent?', what: 'send 20 percent' },
      { ...common, id: '0:0:1', kind: 'number', evidence: 'Actually 25 percent', numbers: [0.25], previous: '0.2', revisedAt: 500 },
      { ...common, id: '500:2:0', at: 500, kind: 'correction', evidence: 'Actually 25 percent', numbers: [0.25] },
    ];
    expect(consolidateSavedPins(rows, 'en')).toEqual([expect.objectContaining({
      id: '0:0:0', evidence: 'Could you send 20 percent?', what: 'send 25 percent', displayText: 'Could you send 25 percent?',
      numbers: [0.25], numberText: '25 percent', previous: '20 percent', revisedAt: 500,
    })]);
  });

  it('retains compatible saved identities and hides only a matched legacy correction', () => {
    const row = (id: string, at: number, pin: Omit<LedgerPin, 'id' | 'at' | 'confidence'>): LedgerPin => ({ id, at, confidence: 0.9, ...pin });
    const rows = [
      row('0:0:0', 0, { kind: 'request', evidence: 'Avery could you send it by Friday', who: 'Avery', what: 'send it', dueText: 'Thursday', due: '2026-11-19', previous: 'Friday', revisedAt: 500 }),
      row('0:0:1', 0, { kind: 'deadline', evidence: 'Thursday', dueText: 'Thursday', due: '2026-11-19', previous: 'Friday', revisedAt: 500 }),
      row('0:0:2', 0, { kind: 'name', evidence: 'Avery', who: 'Avery' }),
      row('500:3:0', 500, { kind: 'correction', evidence: 'Actually Thursday', due: '2026-11-19', dueText: 'Thursday' }),
      row('500:4:0', 500, { kind: 'correction', evidence: 'Actually 20 percent', numbers: [0.2] }),
    ];
    const merged = consolidateSavedPins(rows, 'en');
    expect(merged.map((pin) => pin.id)).toEqual(['0:0:0', '500:4:0']);
    expect(merged[0]).toMatchObject({ kind: 'request', who: 'Avery', dueText: 'Thursday', previous: 'Friday' });
    expect(rows).toHaveLength(5);
  });
});
