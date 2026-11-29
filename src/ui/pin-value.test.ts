// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { messages } from '../i18n';
import { MeetingSession } from '../meeting';
import presentations from './fixtures/row-presentation.json';
import { hasLedgerContent, presentPin, renderLedgerRow } from './pin-value';

describe('authored ledger presentation', () => {
  it.each(presentations)('keeps the intent of $text', ({ text, what, previous, mark }) => {
    const session = new MeetingSession('en', { mode: 'demo', now: () => new Date(2026, 10, 22, 12).valueOf() });
    session.ingest(text);
    const [pin] = session.pins;
    expect(pin).toBeDefined();
    expect(presentPin(pin, 'en', text)).toMatchObject({ what, previous, originals: [text] });
    const row = renderLedgerRow(pin, { copy: messages.en, lang: 'en', original: text });
    expect(row.querySelector('mark')?.textContent?.replaceAll('\u00a0', ' ')).toBe(mark);
    expect(row.querySelector('del')?.textContent?.replaceAll('\u00a0', ' ')).toBe(previous);
    expect(row.querySelector('summary time')).toBeTruthy();
    expect(row.querySelector('.row-original-panel')?.textContent).toBe(text);
  });
});

it('omits empty rows and bare figures from presentation without changing extraction', () => {
  const session = new MeetingSession('en', { mode: 'demo' });
  session.ingest('Seven? I thought we said eight.');
  const bare = session.pins.find((pin) => presentPin(pin, 'en').what === '7?');
  expect(bare).toBeDefined();
  expect(hasLedgerContent(bare!, 'en')).toBe(false);
  expect(hasLedgerContent({ kind: 'words', text: '', at: 0, id: 'empty' }, 'en')).toBe(false);
  expect(hasLedgerContent({ ...bare!, evidence: 'Need 7 seats', displayText: 'Need 7 seats' }, 'en')).toBe(true);
});

it.each(['a.m.', 'p.m.', 'U.S.', 'e.g.'])('retains the final dot of the abbreviation %s', (abbr) => {
  const text = 'Please include the label ' + abbr;
  const session = new MeetingSession('en', { mode: 'demo' });
  session.ingest(text);
  expect(presentPin(session.pins[0], 'en', text).what).toContain(abbr);
});
