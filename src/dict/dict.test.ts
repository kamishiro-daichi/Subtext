import { describe, expect, it } from 'vitest';
import { dictionary, findTerms, findTermSpans, lookupTerm, lookupTermById, parseTermHint } from './index';

describe('offline term hints', () => {
  it.each(['en', 'ja'] as const)('has unique original entries with 3 stages for %s', (language) => {
    const entries = dictionary(language);
    expect(entries.filter(({ kind }) => kind !== 'phrase')).toHaveLength(80);
    expect(entries.filter(({ kind }) => kind === 'phrase')).toHaveLength(language === 'en' ? 78 : 8);
    expect(new Set(entries.map(({ term }) => term)).size).toBe(entries.length);
    expect(entries.every(({ hint1, hint2, meaning }) => [hint1, hint2, meaning].every((line) => line.trim()))).toBe(true);
  });

  it.each(['en', 'ja'] as const)('has stable IDs, levels, and short glosses for %s', (language) => {
    const entries = dictionary(language);
    expect(new Set(entries.map(({ id }) => id)).size).toBe(entries.length);
    for (const entry of entries) {
      expect(lookupTermById(entry.id)).toEqual({ entry, language });
      expect([1, 2, 3]).toContain(entry.level);
      if (entry.kind === 'phrase') {
        expect(entry.offer?.trim()).toBeTruthy();
        expect(entry.offer!.split(/\s+/u).length).toBeLessThanOrEqual(10);
        if (language === 'en') {
          expect(entry.offerJa?.trim()).toBeTruthy();
          expect(Array.from(entry.offerJa!).length).toBeLessThanOrEqual(25);
          expect(entry.ja?.trim()).toBeTruthy();
          expect(Array.from(entry.ja!).length).toBeLessThanOrEqual(25);
        } else expect(Array.from(entry.offer!).length).toBeLessThanOrEqual(25);
      }
      const gloss = entry.gloss.trim();
      const length = language === 'en' ? gloss.split(/\s+/u).filter(Boolean).length : Array.from(gloss).length;
      expect(length).toBeGreaterThan(0);
      expect(length).toBeLessThanOrEqual(language === 'en' ? 10 : 25);
    }
  });

  it('matches whole English terms and prefers the most specific hit', () => {
    expect(findTerms('We need the API quota for this sprint planning, including the burndown chart.', 'en')
      .map(({ term }) => term)).toEqual(['API quota', 'Sprint planning', 'Burn-down chart']);
    expect(findTerms('Capital to lead times', 'en')).toEqual([]);
  });

  it('accepts local Japanese aliases and distinguishes the term from nearby text', () => {
    expect(lookupTerm('ＡＰＩクォータ', 'ja')?.term).toBe('APIの上限');
    expect(findTerms('APIの上限とレイテンシーを確認してください。', 'ja').map(({ term }) => term))
      .toEqual(['APIの上限', 'レイテンシ']);
  });

  it('finds exact source spans for aliases, casing, repeated terms and source whitespace', () => {
    const source = '  ＣＩＲＣＬＥ\tback, aligned with the deliverables; EOD for EOD. w/legal';
    expect(findTermSpans(source, 'en').map(({ entry, start, end }) => [entry.term, source.slice(start, end)]))
      .toEqual([
        ['Circle back', 'ＣＩＲＣＬＥ\tback'], ['Align', 'aligned'], ['Deliverable', 'deliverables'],
        ['EOD', 'EOD'], ['EOD', 'EOD'], ['w/', 'w/'],
      ]);
    const japanese = 'ＡＰＩクォータを確認してリスケします';
    expect(findTermSpans(japanese, 'ja').map(({ start, end }) => japanese.slice(start, end)))
      .toEqual(['ＡＰＩクォータ', 'リスケ']);
  });

  it('accepts only the three staged one-line fields in an AI hint', () => {
    const value = { hint1: 'Think of a queue.', hint2: 'Items are waiting between stages.', meaning: 'A work queue stores tasks waiting to run.' };
    expect(parseTermHint(JSON.stringify(value))).toEqual(value);
    expect(parseTermHint(JSON.stringify({ ...value, action: 'send' }))).toBeNull();
    expect(parseTermHint(JSON.stringify({ ...value, meaning: '' }))).toBeNull();
  });
});
