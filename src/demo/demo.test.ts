import { afterEach, expect, it, vi } from 'vitest';
import { MeetingSession, type MeetingPin } from '../meeting';
import { DEMO_DURATION_MS, DEMO_LINES, DEMO_LISTENER, playDemo } from './index';

afterEach(() => { vi.useRealTimers(); });

it.each(['en', 'ja'] as const)('plays the first %s fixture immediately and only emits allowlisted lines', (language) => {
  vi.useFakeTimers();
  const onLine = vi.fn();
  const onEnd = vi.fn();
  playDemo(language, onLine, onEnd);
  expect(onLine.mock.calls).toEqual([[DEMO_LINES[language][0], 0]]);
  vi.advanceTimersByTime(DEMO_DURATION_MS - 1);
  expect(onLine.mock.calls).toEqual(DEMO_LINES[language].map((line, index) => [line, index]));
  expect(onEnd).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(onEnd).toHaveBeenCalledOnce();
});

it('emits no further lines after the user stops', () => {
  vi.useFakeTimers();
  const onLine = vi.fn();
  const onEnd = vi.fn();
  const playback = playDemo('en', onLine, onEnd);
  playback.stop();
  vi.advanceTimersByTime(DEMO_DURATION_MS);
  expect(onLine).toHaveBeenCalledOnce();
  expect(onEnd).not.toHaveBeenCalled();
});

it.each([
  { language: 'en', who: 'Ms. Vale', listener: 'Alex', friday: 'next Friday', thursday: 'next Thursday' },
  { language: 'ja', who: '田中さん', listener: '鈴木さん', friday: '来週金曜', thursday: '来週木曜' },
] as const)('shows single points and in-place corrections throughout the $language demo', ({
  language, who, listener, friday, thursday,
}) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 27, 10));
  const session = new MeetingSession(language, { mode: 'demo', ownName: DEMO_LISTENER[language] });
  const ledger: Array<{ added: MeetingPin[]; rows: readonly MeetingPin[] }> = [];
  playDemo(language, (text) => {
    const ids = new Set(session.pins.map((pin) => pin.id));
    session.ingest(text);
    const rows = session.pins.map((pin) => ({ ...pin }));
    ledger.push({ added: rows.filter((pin) => !ids.has(pin.id)), rows });
  });
  vi.advanceTimersByTime(DEMO_DURATION_MS);

  expect(ledger).toHaveLength(DEMO_LINES[language].length);
  for (const [index, step] of ledger.entries()) {
    expect(step.added.length, `New rows from ${language} utterance ${index + 1}`).toBeLessThanOrEqual(1);
  }

  const [request, question, correction] = ledger;
  expect(request.added).toEqual([expect.objectContaining({
    kind: 'request', who, due: '2026-12-04', dueText: friday, evidence: DEMO_LINES[language][0],
  })]);
  expect(question.added).toEqual([expect.objectContaining({ kind: 'question_to_me', who: listener })]);
  expect(correction.added).toHaveLength(0);
  expect(correction.rows).toHaveLength(2);
  expect(correction.rows[0]).toMatchObject({
    id: request.added[0].id,
    at: request.added[0].at,
    kind: 'request',
    who,
    evidence: DEMO_LINES[language][0],
    due: '2026-12-03',
    dueText: thursday,
    previous: friday,
    revisedAt: session.startedAt + 8_000,
  });
  expect(correction.rows[1]).toEqual(question.added[0]);
  expect(ledger[10].added).toHaveLength(0);
  expect(session.stop().pins).toHaveLength(12);
});


it('resumes the demo from its paused position without repeating lines', () => {
  vi.useFakeTimers();
  const onLine = vi.fn();
  const playback = playDemo('en', onLine);
  vi.advanceTimersByTime(2_000);
  playback.pause();
  vi.advanceTimersByTime(10_000);
  expect(onLine).toHaveBeenCalledOnce();
  playback.resume();
  vi.advanceTimersByTime(1_999);
  expect(onLine).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(1);
  expect(onLine).toHaveBeenCalledTimes(2);
  playback.stop();
});
