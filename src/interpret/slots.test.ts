import { expect, it } from 'vitest';
import { clampSlots, Slots, type Slotted } from './slots';

const item = (keep: string, now?: true, kind = 'figure'): Slotted => ({ kind, keep, ...(now ? { now } : {}) });
const keeps = (slots: readonly (Slotted | undefined)[]) => slots.map((place) => place?.keep);

it('keeps the number of places between three and five', () => {
  expect(clampSlots(undefined)).toBe(4);
  expect(clampSlots(1)).toBe(3);
  expect(clampSlots(9)).toBe(5);
  expect(clampSlots(4.4)).toBe(4);
});

it('gives each new item the next free place and leaves the others where they were', () => {
  const board = new Slots<Slotted>(4);
  expect(keeps(board.update([item('Friday')]))).toEqual(['Friday', undefined, undefined, undefined]);
  expect(keeps(board.update([item('3 pm'), item('Friday')]))).toEqual(['Friday', '3 pm', undefined, undefined]);
  expect(keeps(board.update([item('can’t', undefined, 'not'), item('3 pm'), item('Friday')]))).toEqual(['Friday', '3 pm', 'can’t', undefined]);
});

it('replaces the oldest item in its own place when a fifth thing arrives, and nothing else moves', () => {
  const board = new Slots<Slotted>(4);
  board.update([item('d'), item('c'), item('b'), item('a')]);
  expect(keeps(board.items())).toEqual(['a', 'b', 'c', 'd']);
  expect(keeps(board.update([item('e'), item('d'), item('c'), item('b'), item('a')]))).toEqual(['e', 'b', 'c', 'd']);
  expect(keeps(board.update([item('f'), item('e'), item('d'), item('c'), item('b')]))).toEqual(['e', 'f', 'c', 'd']);
});

it('lets a dimmed item grow and settle in the place it already had', () => {
  const board = new Slots<Slotted>(4);
  board.update([item('can’t submit', true, 'not')]);
  board.update([item('Friday', true), item('can’t submit', undefined, 'not')]);
  expect(keeps(board.items())).toEqual(['can’t submit', 'Friday', undefined, undefined]);
  const settled = board.update([item('Friday at 3 pm'), item('can’t submit', undefined, 'not')]);
  expect(keeps(settled)).toEqual(['can’t submit', 'Friday at 3 pm', undefined, undefined]);
  expect(settled[1]?.now).toBeUndefined();
});

it('drops a dimmed item that did not become anything, instead of leaving it behind', () => {
  const board = new Slots<Slotted>(3);
  board.update([item('12', true)]);
  expect(keeps(board.update([]))).toEqual([undefined, undefined, undefined]);
});

it('shows each thing once, even when it is said again', () => {
  const board = new Slots<Slotted>(4);
  // Friday takes one place; of two new items the older is placed first.
  expect(keeps(board.update([item('Friday'), item('Friday'), item('3 pm')]))).toEqual(['3 pm', 'Friday', undefined, undefined]);
});

it('changes the number of places and keeps the newest placed items that still fit', () => {
  const board = new Slots<Slotted>(5);
  board.update([item('e'), item('d'), item('c'), item('b'), item('a')]);
  board.resize(3);
  expect(board.count).toBe(3);
  expect(keeps(board.items())).toEqual(['c', 'd', 'e']);
  board.resize(5);
  expect(board.items()).toHaveLength(5);
});

it('places items new at the same moment in the order they were said, when the caller says when', () => {
  const board = new Slots<Slotted>(4);
  const said = (keep: string, order: number, kind = 'figure'): Slotted => ({ kind, keep, order });
  expect(keeps(board.update([said('can’t', 100, 'not'), said('Friday at 3 pm', 101)]))).toEqual(['can’t', 'Friday at 3 pm', undefined, undefined]);
});
