import { expect, it } from 'vitest';
import { extractPins, type Pin } from '../rules';
import { MeetingSession } from './index';

it('rewinds 30 seconds of final text with one idea per line and omits the transcript by default', () => {
  let now = new Date(2026, 10, 27, 10).getTime();
  const session = new MeetingSession('en', { now: () => now });
  session.ingest('Please share the notes by EOD.');
  now += 2_000;
  const text = 'Ms. Vale, could you finish the draft? Then share the notes.';
  session.ingest(text);
  now += 29_000;
  const rewind = session.rewind();
  expect(rewind.originals.map((line) => line.text)).toEqual([text]);
  expect(rewind.lines.map((line) => line.text)).toEqual(['Ms. Vale, could you finish the draft?', 'Then share the notes.']);
  expect(session.stop().pins.length).toBeGreaterThan(0);
  expect(session.stop().transcript).toBeUndefined();
  expect(session.rewind().originals).toEqual([]);
});

it('includes the raw text only when transcript retention was selected', () => {
  const now = new Date(2026, 10, 27, 10).getTime();
  const session = new MeetingSession('ja', { now: () => now, keepTranscript: true });
  session.ingest('明日までに資料を共有してください。', 'me');
  expect(session.stop().transcript).toEqual([{ at: now, text: '明日までに資料を共有してください。', speaker: 'me' }]);
});

it('keeps originals available beside demo AI adjustments during the session', async () => {
  const now = new Date(2026, 10, 27, 10).getTime();
  const text = 'Please share the notes by EOD.';
  const session = new MeetingSession('en', {
    mode: 'demo', now: () => now,
    enhancePins: async (line) => ({
      pins: extractPins(line.text, 'en', { now: new Date(line.at) }).filter((pin) => pin.kind === 'deadline'),
      source: 'in_cloud',
    }),
  });
  session.ingest(text);
  expect(session.source).toBe('rules');
  await Promise.resolve();
  expect(session.pins).toMatchObject([{ kind: 'request', what: 'share the notes', dueText: 'EOD', inferenceSource: 'in_cloud' }]);
  const adjusted = session.pins[0];
  expect(session.originalForPin(adjusted.id)).toBe(text);
  expect(session.source).toBe('in_cloud');
  expect(session.stop().transcript).toBeUndefined();
  expect(session.originalForPin(adjusted.id)).toBeUndefined();
});

it('keeps private rewind text on the rules result if an enhancer reports cloud inference', async () => {
  const session = new MeetingSession('en', {
    enhanceRewind: async () => ({ lines: ['adjusted'], source: 'in_cloud' }),
  });
  session.ingest('Please show the draft.');
  const original = session.rewind();
  expect(await session.enhanceRewind(original)).toEqual({ ...original, intent: 'fail' });
  expect(session.source).toBe('rules');
});

it('checks the second name in a single name row and keeps the rewind badge separate', async () => {
  const original = 'Ms. Vale and Mr. Reed joined the meeting.';
  const session = new MeetingSession('en', {
    mode: 'demo',
    async enhancePins(line) {
      return { pins: extractPins(line.text, 'en').filter((pin) => pin.who === 'Mr. Reed'), source: 'in_cloud' };
    },
    async enhanceRewind(lines) {
      return { lines: lines.map(({ text }) => text), source: 'on_device' };
    },
  });
  session.ingest(original);
  await Promise.resolve();
  expect(session.pins).toMatchObject([{ kind: 'name', who: 'Ms. Vale', inferenceSource: 'in_cloud' }]);
  expect(session.pins[0].displayText).toContain('Ms. Vale');
  expect(session.pins[0].displayText).toContain('Mr. Reed');
  expect(session.originalForPin(session.pins[0].id)).toBe(original);
  expect((await session.enhanceRewind(session.rewind())).source).toBe('on_device');
  expect(session.source).toBe('in_cloud');
});

it('leaves a request on rules when AI verifies a name outside its slots', async () => {
  const session = new MeetingSession('en', {
    mode: 'demo',
    async enhancePins(line) {
      return { pins: extractPins(line.text, 'en').filter((pin) => pin.who === 'Mr. Reed'), source: 'in_cloud' };
    },
  });
  session.ingest('Ms. Vale and Mr. Reed, could you send the draft?');
  await Promise.resolve();
  expect(session.pins).toMatchObject([{ kind: 'request', who: 'Ms. Vale' }]);
  expect(session.pins[0].inferenceSource).toBeUndefined();
  expect(session.source).toBe('rules');
});

it.each([true, false])('a correction keeps its rule provenance when AI finishes before correction: %s', async (early) => {
  let now = new Date(2026, 10, 27, 10).getTime();
  const original = 'Ms. Vale, could you send the draft by next Friday?';
  const atomic = extractPins(original, 'en', { now: new Date(now) });
  let finish!: (result: { pins: Pin[]; source: 'in_cloud' }) => void;
  const pending = new Promise<{ pins: Pin[]; source: 'in_cloud' }>((resolve) => { finish = resolve; });
  const session = new MeetingSession('en', { mode: 'demo', now: () => now, enhancePins: () => pending });
  session.ingest(original);
  const originalId = session.pins[0].id;
  const aiResponse = { pins: atomic, source: 'in_cloud' } as const;
  if (early) {
    finish(aiResponse);
    await pending;
    expect(session.pins[0].inferenceSource).toBe('in_cloud');
  }

  now += 8_000;
  session.ingest('Actually, make that next Thursday.');
  finish(aiResponse);
  await pending;
  expect(session.pins).toMatchObject([{
    id: originalId, kind: 'request', who: 'Ms. Vale', what: 'send the draft', due: '2026-12-03', previous: 'next Friday',
  }]);
  expect(session.pins[0].inferenceSource).toBeUndefined();
  expect(session.originalForPin(originalId)).toBeUndefined();
  expect(session.source).toBe('rules');
});

it('removes a pin from saved records and restores it at most once before stop', () => {
  const session = new MeetingSession('en', { now: () => 0 });
  session.ingest('Please send the agenda.');
  const first = session.pins[0];
  const undo = session.removePin(first.id)!;
  session.ingest('Please share the review notes.');
  expect(session.pins).toHaveLength(1);
  expect(session.pins[0].id).not.toBe(first.id);
  undo();
  undo();
  expect(session.pins[0]).toBe(first);
  expect(session.pins).toHaveLength(2);
  const lateUndo = session.removePin(first.id)!;
  expect(session.stop().pins.map((pin) => pin.id)).not.toContain(first.id);
  lateUndo();
  expect(session.pins).toHaveLength(1);
});

it.each([
  ['en', 'The train leaves at 10:45.', '10:45'],
  ['en', 'The room opens at 3:15.', '3:15'],
  ['ja', '集合は午前九時です。', '午前九時'],
  ['ja', '閉館は午後四時です。', '午後四時'],
] as const)('retains an announced time without making it a request: %s %s', (lang, text, expected) => {
  const session = new MeetingSession(lang);
  session.ingest(text);
  expect(session.pins).toHaveLength(1);
  expect(session.pins[0]).toMatchObject({ clockText: expected });
  expect(session.pins[0].kind).not.toBe('request');
});

it.each(['The exhibition opens on Monday.', 'The trip is next Friday.'])('keeps an announced date in %s', (text) => {
  const session = new MeetingSession('en');
  session.ingest(text);
  expect(session.pins).toHaveLength(1);
  expect(session.pins[0].dueText).toMatch(/Monday|Friday/);
});

it.each([
  ['The train leaves at 8:00 a.m.', 'Actually, make that 8:45 a.m.', '8:45 a.m.'],
  ['The table is booked for 7:00 p.m.', 'Actually, make that 7:30 p.m.', '7:30 p.m.'],
])('keeps the literal clock abbreviation when a correction is kept in the memo: %s', (first, correction, clock) => {
  const session = new MeetingSession('en');
  session.ingest(first);
  session.ingest(correction);
  expect(session.stop().pins).toMatchObject([{ clockText: clock }]);
});
