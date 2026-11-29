// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb';
import { expect, it } from 'vitest';
import english from '../data/dict/en.json';
import { findTerms, lookupTerm } from '../src/dict';
import { messages } from '../src/i18n';
import { MeetingSession } from '../src/meeting';
import { createStore, type MeetingRecord } from '../src/store';
import { twinLine } from '../src/twin';
import { recordsView } from '../src/ui/records';
import { openTermSheet } from '../src/ui/term-sheet';

const expressions = english.filter(entry => Number(entry.id.split(':')[1]) >= 121 && !('vague' in entry && entry.vague));
const attribution = /\b(?:dialect|accent|ethnicity|ethnic|nationality|speakerOrigin|speakerRegion|speakerGroup|variety|southerner|midwesterner|new englander|new yorker)\b|話者の出身|方言|訛り|民族/iu;

it('gives all 30 expressions short authored glosses and confirmation offers in both languages', () => {
  expect(expressions).toHaveLength(30);
  for (const { term, gloss, ja, offer, offerJa, ...fields } of expressions) {
    expect(lookupTerm(term, 'en')?.id).toBe(fields.id);
    expect(gloss.trim().split(/\s+/u).length).toBeLessThanOrEqual(10);
    expect(ja?.trim()).toBeTruthy();
    expect(Array.from(ja!).length).toBeLessThanOrEqual(25);
    expect(offer).toMatch(/\?$/u);
    expect(offer!.split(/\s+/u).length).toBeLessThanOrEqual(10);
    expect(offerJa).toMatch(/？$/u);
    expect(Array.from(offerJa!).length).toBeLessThanOrEqual(25);
    expect(JSON.stringify({ term, gloss, ja, offer, offerJa, ...fields }).toLowerCase()).not.toMatch(attribution);
  }
});

it.each([
  ['Bring a can of pop.', 'Pop'], ['I prefer pop to drink.', 'Pop'],
  ['It was wicked fast!', 'Wicked'], ['This table is wicked expensive.', 'Wicked'],
  ['A coffee to go.', 'To go'], ['Can I get this order to go?', 'To go'],
  ['Y’all can sit here.', "Y'all"], ['Thanks, y’all!', "Y'all"],
])('matches the conversational sense in %s', (line, term) => {
  expect(findTerms(line, 'en').map(entry => entry.term)).toContain(term);
});

it.each([
  ['Pop the balloon.', 'Pop'], ['Pop over tomorrow.', 'Pop'],
  ['A wicked witch.', 'Wicked'], ['That was wicked of him.', 'Wicked'],
  ['We need to go now.', 'To go'], ['I want to go buy dinner.', 'To go'],
])('does not attach a different sense to %s', (line, term) => {
  expect(findTerms(line, 'en').map(entry => entry.term)).not.toContain(term);
});

it('keeps expression help about the words through the real record, hint and learning paths', async () => {
  const factory = new IDBFactory();
  const local = createStore(() => factory);
  const session = new MeetingSession('en', { registeredNames: ['Priya'] });
  const text = 'Priya, please bring a can of pop for y’all.';
  session.ingest(text);
  const matches = findTerms(text, 'en');
  expect(matches.map(e => e.term)).toEqual(['Pop', "Y'all"]);
  const signal = twinLine(text, 'en', session.pins, 1000, () => true);
  await local.updateTwin({ type: 'heard', line: signal, sessionStartedAt: 1000, flagged: true });
  for (const { id } of matches) await local.updateTwin({ type: 'hint', termId: id, stage: 'meaning' });
  const record: MeetingRecord = { ...session.stop(), id: 'meeting', mode: 'meeting', language: 'en', words: matches.map(e => e.term) };
  await local.saveRecord(record);
  const [saved] = await local.listRecords();
  const twin = await local.getTwin();
  expect(saved.words).toEqual(['Pop', "Y'all"]);
  expect(saved.transcript).toBeUndefined();
  expect(Object.keys(twin.words).sort()).toEqual(matches.map(e => e.id).sort());
  expect(JSON.stringify(twin)).not.toContain('Priya');
  for (const lang of ['en', 'ja'] as const) {
    const copy = messages[lang];
    const view = recordsView(copy, lang, [saved], saved.id, {
      select() {}, update: async () => undefined, copy: async () => {}, delete: async () => {}, term() {},
    });
    for (const { term } of matches) {
      const sheet = openTermSheet(view, { copy, language: 'en', term, saved: () => false, save: async () => {} });
      for (const button of sheet.querySelectorAll<HTMLButtonElement>('button')) {
        if (button.textContent === copy.hintAnother) { button.click(); button.click(); }
      }
      expect(sheet.textContent).toContain(lookupTerm(term, 'en')!.meaning);
    }
    expect([view.textContent, JSON.stringify(saved), JSON.stringify(twin)].join(' ').toLowerCase()).not.toMatch(attribution);
  }
});
