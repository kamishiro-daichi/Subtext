import { expect, it } from 'vitest';
import { LOOK_BACK_MS, MAX_CANDIDATES, RecentWords, TOO_FRESH_MS } from './recent';

it('times a word when it first appears and keeps that time while the sentence grows', () => {
  const heard = new RecentWords('en');
  heard.partial('the quarterly', 1000);
  heard.partial('the quarterly forecast', 2000);
  heard.final('the quarterly forecast is', 3000);
  // Looking back from 4 s: "forecast" appeared at 2 s, "quarterly" at 1 s, newest first. Small words are left out.
  expect(heard.candidates(4000)).toEqual(['forecast', 'quarterly']);
});

it('leaves out a word that appeared at the moment of the press, small words, numbers and repeats', () => {
  const heard = new RecentWords('en');
  heard.final('the budget is 25 percent and the budget again', 1000);
  expect(heard.candidates(1000 + TOO_FRESH_MS - 1)).toEqual([]);
  expect(heard.candidates(2000)).toEqual(['again', 'budget', 'percent']);
});

it('looks back only a few seconds and forgets older words', () => {
  const heard = new RecentWords('en');
  heard.final('ephemeral', 0);
  expect(heard.candidates(LOOK_BACK_MS)).toEqual(['ephemeral']);
  expect(heard.candidates(LOOK_BACK_MS + 1)).toEqual([]);
  heard.final('ubiquitous', 40000);
  expect(heard.candidates(41000)).toEqual(['ubiquitous']);
});

it('offers at most a handful of words', () => {
  const heard = new RecentWords('en');
  heard.final('alpha bravo charlie delta echo foxtrot golf hotel india juliet', 0);
  expect(heard.candidates(1000)).toHaveLength(MAX_CANDIDATES);
  expect(heard.candidates(1000)[0]).toBe('juliet');
});

it('re-times a word the recogniser revised', () => {
  const heard = new RecentWords('en');
  heard.partial('wreck a nice beach', 1000);
  heard.partial('recognize speech', 2500);
  expect(heard.candidates(3500)).toEqual(['speech', 'recognize']);
});

it('holds nothing after it is cleared', () => {
  const heard = new RecentWords('en');
  heard.final('something unusual', 0);
  heard.clear();
  expect(heard.candidates(1000)).toEqual([]);
});
