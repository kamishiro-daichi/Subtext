import { expect, it } from 'vitest';
import { dictionary, findTerms, lookupTerm } from '../dict';
import { practiceScripts } from './script';

it('supplies an original offline gloss for every declared indirect phrase', () => {
  const lines = Object.values(practiceScripts).flatMap((script) => [...script.rounds, ...script.variants])
    .flatMap((round) => round.lines);
  for (const line of lines) {
    for (const phrase of line.phrases ?? []) {
      const entry = lookupTerm(phrase, 'en');
      expect(entry?.kind, phrase).toBe('phrase');
      expect(entry?.gloss.length, phrase).toBeGreaterThan(0);
      expect(entry?.ja?.trim(), phrase).toBeTruthy();
      expect(findTerms(line.text, 'en'), phrase).toContain(entry);
    }
  }
  expect(dictionary('en').filter(({ kind, vague }) => kind === 'phrase' && !vague)).toHaveLength(70);
});
