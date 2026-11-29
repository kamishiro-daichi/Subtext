import { expect, it } from 'vitest';
import type { LedgerPin, Pin } from '../rules';
import { plainRestatement } from './restatement';

it('puts the clause first and makes the action’s negative explicit', () => {
  const original = "We won't publish it unless Priya agrees.";
  const pin: Pin = { kind: 'condition', evidence: original, condition: 'unless Priya agrees', negated: true, confidence: 1 };
  expect(plainRestatement(original, [pin], 'en')).toBe('Unless Priya agrees, we will not publish it.');
});

it('uses the effective correction without carrying the discarded value into the restatement', () => {
  const original = "We're in room 4B. Sorry, 4D.";
  const row: LedgerPin = { id: '0', at: 0, kind: 'correction', evidence: original, previous: '4B',
    displayText: "We're in room 4D.", confidence: 1 };
  expect(plainRestatement(original, [row], 'en', row)).toBe("We're in room 4D.");
});
