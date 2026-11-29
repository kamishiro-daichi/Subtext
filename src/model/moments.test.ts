import { describe, expect, it } from 'vitest';
import { oneToConfirm, wentByFast } from './moments';

const base = { at: 60_000, pressesAt: [], otherKeyPinsAt: [] };

describe('went by fast', () => {
  it('marks a pin followed by an unresolved press within fifteen seconds', () => {
    expect(wentByFast({ ...base, pressesAt: [70_000] })).toBe('press');
    expect(wentByFast({ ...base, pressesAt: [70_000], resolved: true })).toBeUndefined();
    expect(wentByFast({ ...base, pressesAt: [80_000] })).toBeUndefined();
    expect(wentByFast({ ...base, pressesAt: [50_000] })).toBeUndefined();
  });

  it('marks overflow only when the key slot was likely missed under a high backlog', () => {
    expect(wentByFast({ ...base, keyMiss: 0.4, target: 0.76, backlog: 2.5 })).toBe('overflow');
    expect(wentByFast({ ...base, keyMiss: 0.4, target: 0.76, backlog: 0.5 })).toBeUndefined();
    expect(wentByFast({ ...base, keyMiss: 0.1, target: 0.76, backlog: 3 })).toBeUndefined();
  });

  it('marks two key pins said within a few seconds of each other', () => {
    expect(wentByFast({ ...base, otherKeyPinsAt: [62_500] })).toBe('crowded');
    expect(wentByFast({ ...base, otherKeyPinsAt: [60_000, 70_000] })).toBeUndefined();
  });
});

describe('one to confirm', () => {
  it('suggests the open pin with the highest stakes, then the earliest, and none when all are confirmed', () => {
    const pins = [
      { id: 'a', at: 1, stakes: 0.3 as const, fast: 'crowded' as const },
      { id: 'b', at: 3, stakes: 1 as const, fast: 'press' as const },
      { id: 'c', at: 2, stakes: 1 as const, fast: 'overflow' as const },
      { id: 'd', at: 0, stakes: 1 as const },
    ];
    expect(oneToConfirm(pins)).toBe('c');
    expect(oneToConfirm(pins.map((pin) => ({ ...pin, confirmed: true })))).toBeUndefined();
  });
});
