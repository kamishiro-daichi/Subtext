import { describe, expect, it } from 'vitest';
import everyday from '../../data/practice/everyday.en.json';
import work from '../../data/practice/en.json';
import { extractPins, type Language } from '../rules';
import { lineLoads, type LoadOptions, type SlotKind } from './loads';

const now = new Date(2026, 10, 21, 12);
const probabilityNew: LoadOptions['probabilityNew'] = (_id, level) => level === 1 ? 0 : 0.7;
type Expected = [kind: SlotKind, load: number, value?: string | number];
interface ScriptLine { id: string; text: string; phrases?: string[] }

function check(text: string, language: Language, expected: Expected[],
  registeredNames: string[] = [], options: LoadOptions = {}): void {
  const pins = extractPins(text, language, { now, ownName: 'Sam', registeredNames });
  const slots = lineLoads(text, language, pins, { now, probabilityNew, ...options });
  expect(slots.map((slot, index) => expected[index]?.length === 3
    ? [slot.kind, slot.load, slot.value ?? slot.text] : [slot.kind, slot.load])).toEqual(expected);
  expect(new Set(slots.map(({ id }) => id)).size).toBe(slots.length);
}

function practiceCases(
  script: typeof work | typeof everyday, names: string[], cases: [id: string, expected: Expected[]][],
): void {
  const lines = [...script.rounds, ...script.round3.variants].flatMap<ScriptLine>(({ lines }) => lines);
  it.each(cases)('assigns the spoken slots and loads for %s', (id, expected) => {
    const line = lines.find((line) => line.id === id)!;
    check(line.text.replaceAll('{name}', 'Sam'), 'en', expected, names, { phrases: line.phrases });
  });
}

describe('Work practice lines', () => {
  practiceCases(work, ['Avery', 'Rin', 'Vale'], [
    ['r1-1', [['date', 1, '2026-11-25'], ['name', 0, 'Rin'], ['name', 0.5, 'Ms. Vale']]],
    ['r1-2', [['date', 1, '2026-11-26'], ['number', 1, 40]]],
    ['r1-3', [['word', 0.7, 'readout'], ['date', 1, '2026-11-25']]],
    ['r1-4', [['word', 0.7, 'pilot'], ['number', 1, 12000], ['number', 1.5, 15], ['correction', 1, 12000]]],
    ['r1-5', [['date', 1, '2026-11-27'], ['time', 1, '02:00'], ['name', 0, 'Sam']]],
    ['r1-6', [['condition', 1, 'if the load test passes']]],
    ['r2-1', [['word', 0.7, 'sign-off'], ['word', 0.7, 'baseline'], ['condition', 1, 'Once we have sign-off']]],
    ['r2-2', [['word', 0.7, 'burn-down chart'], ['word', 0.7, 'sprint planning'], ['name', 0, 'Rin']]],
    ['r2-3', [['word', 0.7, 'Latency'], ['number', 1, 0.2], ['number', 1.5, 0.25], ['correction', 1.5, 0.25]]],
    ['r2-5', [['word', 0.7, 'API quota'], ['name', 0, 'Sam']]],
    ['r3a-2', [['correction', 1.5, '4D']]],
    ['r3a-3', [['number', 1, 5], ['number', 1.5, 12]]],
    ['r3b-2', [['word', 0.7, 'SLA'], ['number', 1, 0.99], ['negation', 1, "won't renew"], ['condition', 1]]],
  ]);
});

describe('Everyday practice lines', () => {
  practiceCases(everyday, ['Jordan', 'Priya', 'Leo'], [
    ['e1-1', [['phrase', 1, 'are we still on'], ['date', 1, '2026-11-21'], ['time', 1, '19:00'], ['name', 0, 'Priya'], ['length', 1 / 15, 16]]],
    ['e1-2', [['number', 1, 25]]],
    ['e1-4', [['time', 1, '07:00'], ['time', 1.5, '07:30'], ['correction', 1.5, '07:30']]],
    ['e1-5', [['phrase', 1, 'under my name'], ['name', 0, 'Sam']]],
    ['e1-6', [['condition', 1, "only if it doesn't rain"], ['negation', 1.5, "doesn't rain"]]],
    ['e2-1', [['phrase', 1, 'a bit pricey for me']]],
    ['e2-2', [['phrase', 1, 'play it by ear']]],
    ['e2-3', [['phrase', 1, 'I might be a little late'], ['phrase', 1, 'I have a thing'], ['time', 1, '06:00']]],
    ['e2-4', [['phrase', 1, "I'll see if I can make it"]]],
    ['e3a-1', [['number', 1, 5], ['number', 1.5, 6], ['correction', 1, 5]]],
    ['e3a-2', [['time', 1, '06:00'], ['time', 1.5, '05:30'], ['correction', 1.5, '05:30']]],
    ['e3a-4', [['date', 1, '2026-11-27'], ['name', 0, 'Priya']]],
    ['e3b-5', [['negation', 1, "don't order"], ['condition', 1, 'until I get there']]],
    ['e3b-6', [['phrase', 1, "it's getting late"], ['phrase', 1, 'call it a night'], ['name', 0, 'Sam']]],
  ]);
});

it('charges one surcharge when three separate quantities compete', () => {
  check('The order includes 18 chairs, 8 tables, and 12 stools.', 'en',
    [['number', 1, 18], ['number', 1.5, 8], ['number', 1, 12]]);
});

it('preserves independent condition scopes and a nested negation', () => {
  check("If rain stops, keep the gate open only if the sensor doesn't beep.", 'en',
    [['condition', 1, 'If rain stops'], ['condition', 1, "only if the sensor doesn't beep"], ['negation', 1.5, "doesn't beep"]]);
});

it('counts a Japanese time as one Figures slot', () => {
  check('集合は午後七時半です。', 'ja', [['time', 1, '19:30']]);
});

it('does not add speed without a measured duration and uses the actual word count when timed', () => {
  const text = 'One person can help with the work if the supervisor reads through all the notes first.';
  const content: Expected[] = [['number', 1, 1], ['condition', 1], ['length', 1 / 15, 16]];
  check(text, 'en', content);
  check(text, 'en', [...content, ['speed', 1.5, 4]], [], { durationMs: 4000 });
  check(text, 'en', content, [], { durationMs: 8000 });
});

it('keeps a known word as a zero-load slot and reads an independent date and time', () => {
  check('Please bring the estimate on Monday at 10:45.', 'en',
    [['word', 0, 'estimate'], ['date', 1, '2026-11-23'], ['time', 1, '10:45']]);
});

it('charges heard repaired amounts as Figures and shows only the current spoken value in Changes', () => {
  const text = 'Allocate twelve boxes. Sorry, thirteen boxes.';
  const pins = extractPins(text, 'en', { now });
  const slots = lineLoads(text, 'en', pins, { now });
  expect(slots.map(({ kind, load, text, previous }) => [kind, load, text, previous])).toEqual([
    ['number', 1, 'twelve', undefined],
    ['number', 1.5, 'thirteen', undefined],
    ['correction', 1.5, 'thirteen', 'twelve'],
  ]);
  expect(slots[0].supersededBy).toBe('thirteen');
  expect(slots[1].supersededBy).toBeUndefined();
  expect(pins.filter((pin) => pin.kind === 'number')).toEqual([]);
});

it('does not charge a previous number in a later utterance that only mentions the new value', () => {
  const text = 'Actually make that thirteen boxes.';
  const pins = extractPins(text, 'en', { now });
  const slots = lineLoads(text, 'en', pins.map((pin) => ({
    ...pin, previous: 'twelve', previousSlot: 'numbers',
  })), { now });
  expect(slots.map(({ kind, load, value }) => [kind, load, value])).toEqual([
    ['number', 1, 13], ['correction', 1, 13],
  ]);
});
