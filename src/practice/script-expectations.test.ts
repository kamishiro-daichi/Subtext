import { describe, expect, it } from 'vitest';
import practice from '../../data/practice/en.json';
import everyday from '../../data/practice/everyday.en.json';
import { MeetingSession } from '../meeting';
import { extractPins } from '../rules';

const now = new Date(2026, 10, 21, 12);
const context = { now, ownName: 'Sam', registeredNames: ['Avery', 'Rin', 'Vale'] };
const rounds = [...practice.rounds, ...practice.round3.variants];
const lines = rounds.flatMap<{ id: string; text: string; expect: string[]; absent?: string[] }>((round) => round.lines);

function asSpoken(text: string): string {
  return text.replaceAll('{name}', 'Sam');
}

describe.each([
  ['work', practice, ['Avery', 'Rin', 'Vale']],
  ['everyday', everyday, ['Jordan', 'Priya', 'Leo']],
] as const)('%s practice', (_scenario, script, registeredNames) => {
  const expected = [...script.rounds, ...script.round3.variants].flatMap<{
    id: string; text: string; expect: string[]; absent?: string[];
  }>((round) => round.lines);
  it.each(expected.map((line) => [line.id, line] as const))('recognizes the rule signals for %s', (_id, line) => {
    const kinds = extractPins(asSpoken(line.text), 'en', { now, ownName: 'Sam', registeredNames }).map((pin) => pin.kind);
    expect(kinds).toEqual(expect.arrayContaining(line.expect));
    for (const absent of line.absent ?? []) expect(kinds).not.toContain(absent);
  });
});

describe('practice ingestion', () => {
  it('keeps unrelated statements separate in the meeting pipeline', () => {
    const session = new MeetingSession('en', { ...context, now: () => now.getTime() });
    session.ingest('The guest count is five; please send the venue plan.');
    expect(session.pins.map((pin) => pin.kind)).toEqual(['number', 'request']);
  });

  it('retains the named question and its corrected date in the same visible row', () => {
    const line = lines.find(({ id }) => id === 'r3a-6')!;
    const session = new MeetingSession('en', { ...context, now: () => now.getTime() });
    session.ingest(asSpoken(line.text));
    expect(session.pins).toEqual([expect.objectContaining({
      kind: 'question_to_me', who: 'Sam', dueText: 'Friday', previous: 'Thursday',
    })]);
  });
});

it('treats a spoken time and its replacement as clock slots rather than quantities', () => {
  const line = everyday.round3.variants[0].lines.find(({ id }) => id === 'e3a-2')!;
  const pins = extractPins(line.text, 'en', { now });
  expect(pins).toEqual([expect.objectContaining({
    kind: 'correction', clock: '05:30', clockText: 'five thirty', previous: 'six',
    previousSlot: 'clock', correctionAcrossSentences: true,
  })]);
  const session = new MeetingSession('en', { ownName: 'Sam', now: () => now.getTime() });
  session.ingest('Sam, can you arrive by six?');
  const id = session.pins[0].id;
  session.ingest('Actually, five thirty.');
  expect(session.pins).toEqual([expect.objectContaining({
    id, kind: 'question_to_me', clock: '05:30', previous: 'six', previousSlot: 'clock',
  })]);
});
