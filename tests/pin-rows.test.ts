// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { messages } from '../src/i18n';
import { MeetingSession } from '../src/meeting';
import { liveView } from '../src/ui/live';
import { recordsView, recordText } from '../src/ui/records';

it('shows a corrected request once with its attached slots in Live, Records and copied text', () => {
  let now = new Date(2026, 10, 27, 10).getTime();
  const copy = messages.en;
  const session = new MeetingSession('en', { now: () => now });
  const live = liveView({ copy, lang: 'en', title: copy.liveMeeting, session, onStop() {}, onSource() {} });

  const original = 'Ms. Vale, please send 12 copies by next Friday only if Legal approves.';
  session.ingest(original);
  live.update();
  const originalRow = live.main.querySelector('.pin-request');
  expect(originalRow).not.toBeNull();
  expect(session.pins).toHaveLength(1);
  expect(session.pins[0]).toMatchObject({
    who: 'Ms. Vale', numbers: [12], dueText: 'next Friday', condition: 'only if Legal approves',
  });

  now += 8_000;
  session.ingest('Actually, make that next Thursday.');
  live.update();
  expect(live.main.querySelectorAll('.pin-rows .row')).toHaveLength(1);
  expect(live.main.querySelector('.pin-request')).toBe(originalRow);
  expect(originalRow?.querySelector('mark')?.textContent).toBe('next Thursday');
  expect(originalRow?.querySelector('del')?.textContent).toBe('next Friday');
  expect(originalRow?.textContent).toContain(copy.pinChanged);
  expect(originalRow?.querySelector('.row-original-panel p')?.textContent).toBe(original);

  const record = { ...session.stop(), id: 'test-record', mode: 'meeting' as const, language: 'en' as const, words: [] };
  const view = recordsView(copy, 'en', [record], record.id, {
    select() {}, delete() {}, copy() {}, term() {}, async update() { return undefined; },
  });
  const rows = view.querySelectorAll('.record-pin');
  expect(rows).toHaveLength(1);
  expect(rows[0].closest('.record-group')?.querySelector('dt')?.textContent).toBe(copy.requests);
  expect(rows[0].querySelector('mark')?.textContent).toBe('next Thursday');
  expect(rows[0].querySelector('del')?.textContent).toBe('next Friday');
  expect(rows[0].textContent).toContain(copy.pinChanged);
  const lines = recordText(record, copy, 'en').split('\n').filter((line) => line.startsWith('• '));
  expect(lines).toHaveLength(1);
  for (const part of ['Ms. Vale', '12 copies', 'next Thursday', 'only if Legal approves', copy.pinChanged, 'next Friday']) {
    expect(lines[0]).toContain(part);
  }
});
