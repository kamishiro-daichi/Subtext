import { describe, expect, it } from 'vitest';
import { dictionary, findTerms } from '.';

// docs/THEORY.md I8: a vague-word entry gives a usual meaning and a line to ask, never an invented number.
describe('vague expressions', () => {
  for (const language of ['en', 'ja'] as const) {
    const vague = dictionary(language).filter((entry) => entry.vague);
    it(`has vague entries in ${language}, each with a line to ask and no number`, () => {
      expect(vague.length).toBeGreaterThanOrEqual(8);
      for (const entry of vague) {
        expect(entry.offer, entry.term).toBeTruthy();
        const fields = [entry.hint1, entry.hint2, entry.meaning, entry.gloss, entry.offer, entry.ja, entry.offerJa];
        for (const field of fields) expect(field ?? '', `${entry.id} ${field}`).not.toMatch(/[0-9０-９]/u);
      }
    });
  }

  it('finds vague expressions in running speech', () => {
    expect(findTerms('Can you look at it when you get a chance?', 'en').map(({ term }) => term)).toContain('When you get a chance');
    expect(findTerms('その件は前向きに検討します', 'ja').map(({ term }) => term)).toContain('前向きに検討します');
  });
});
