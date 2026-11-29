import { describe, expect, it } from 'vitest';
import { extractPins } from '../rules';
import { readbackLine } from './readback';

const now = new Date('2026-11-25T09:00:00');

describe('readback lines', () => {
  it('confirms a request with its deadline in the words that were said', () => {
    const pins = extractPins('Could you send the report by Friday?', 'en', { now });
    const lines = pins.map((pin) => readbackLine(pin, 'en')).filter(Boolean);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toMatch(/^Just to confirm: .*Friday\?$/);
  });

  it('never quotes a value that is not in the evidence', () => {
    const line = readbackLine({ kind: 'request', evidence: 'Send it over.', confidence: 1, what: 'the invoice', dueText: 'Friday' }, 'en');
    expect(line).toBeUndefined();
  });

  it('has no line for a plain question to the user, who needs to answer instead', () => {
    expect(readbackLine({ kind: 'question_to_me', evidence: 'Can you come?', confidence: 1 }, 'en')).toBeUndefined();
  });

  it('reads back a request phrased as a question, and keeps the unit with a number', () => {
    expect(readbackLine({ kind: 'question_to_me', evidence: 'Sam, could you send the report by Friday?', confidence: 1,
      what: 'send the report', dueText: 'Friday' }, 'en')).toBe('Just to confirm: send the report, by Friday?');
    expect(readbackLine({ kind: 'number', evidence: 'And the budget is 40 dollars.', confidence: 1, numberText: '40' } as never, 'en'))
      .toBe('Just to confirm: 40 dollars?');
  });

  it('confirms a changed time and a condition in Japanese', () => {
    expect(readbackLine({ kind: 'correction', evidence: '3時じゃなくて4時でお願いします', confidence: 1,
      previous: '3時', previousSlot: 'clock', clockText: '4時' }, 'ja')).toBe('確認です。3時ではなく4時、で合っていますか？');
    expect(readbackLine({ kind: 'condition', evidence: '雨なら中止です', confidence: 1, condition: '雨なら' }, 'ja'))
      .toBe('確認です。「雨なら」が条件、で合っていますか？');
  });
});
