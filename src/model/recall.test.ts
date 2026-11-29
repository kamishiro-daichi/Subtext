import { describe, expect, it } from 'vitest';
import type { MeetingPin } from '../meeting';
import type { MeetingRecord } from '../store';
import { pickRecall } from './recall';

const now = new Date(2026, 10, 25, 9);
function record(id: string, pins: Partial<MeetingPin>[], endedAt = now.getTime() - 3_600_000, checked: string[] = []): MeetingRecord {
  return {
    id, startedAt: endedAt - 600_000, endedAt, language: 'en', mode: 'meeting', words: [], checkedPinIds: checked,
    pins: pins.map((pin, index) => ({ id: `${id}-${index}`, at: endedAt, evidence: 'x', confidence: 1, kind: 'request', ...pin }) as MeetingPin),
  };
}

describe('bring one back', () => {
  it('picks the user\'s own task due soonest, and nothing for someone else\'s', () => {
    const records = [record('a', [
      { kind: 'request', who: 'Priya', due: '2026-11-25', what: 'book the hall' },
      { kind: 'question_to_me', who: 'Sam', due: '2026-11-27', what: 'send the report' },
      { kind: 'request', who: 'Sam', due: '2026-11-25', what: 'bring plates' },
    ])];
    const recall = pickRecall(records, 'Sam', now);
    expect(recall?.pin.what).toBe('bring plates');
    expect(recall?.days).toBe(0);
  });

  it('skips checked tasks, far dates and tasks without a date', () => {
    const records = [record('b', [
      { kind: 'request', who: 'Sam', due: '2026-11-25', what: 'done already' },
      { kind: 'request', who: 'Sam', due: '2026-12-10', what: 'far away' },
      { kind: 'request', who: 'Sam', what: 'no date' },
    ], undefined, ['b-0'])];
    expect(pickRecall(records, 'Sam', now)).toBeUndefined();
  });

  it('keeps an overdue task from yesterday but not older', () => {
    expect(pickRecall([record('c', [{ kind: 'request', who: 'Sam', due: '2026-11-24' }])], 'Sam', now)?.days).toBe(-1);
    expect(pickRecall([record('d', [{ kind: 'request', who: 'Sam', due: '2026-11-22' }])], 'Sam', now)).toBeUndefined();
  });
});
