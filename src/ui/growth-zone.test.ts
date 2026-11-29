// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { takeSnapshot } from '../model/snapshots';
import { defaultSettings } from '../store';
import { createTwin } from '../twin';
import { growthZone } from './growth-zone';

const day = 86_400_000;
const at = Date.UTC(2026, 10, 1);
afterEach(() => vi.useRealTimers());

it('waits a full week even when same-day evidence sharply moves the model', () => {
  vi.useFakeTimers();
  vi.setSystemTime(at + 60_000);
  const twin = createTwin();
  twin.snapshots = takeSnapshot([], twin.listener.means, at);
  twin.listener.means.m -= 2;
  const view = growthZone(twin, defaultSettings(), 'en');
  expect(view.textContent).toContain('Come back after a week of conversations to see what changed.');
  expect(view.textContent).not.toMatch(/outline grew|would now add help|dotted outline/u);
});

it('compares an eight-day snapshot and reports axis growth only above its posterior uncertainty', () => {
  vi.useFakeTimers();
  vi.setSystemTime(at + 8 * day);
  const twin = createTwin();
  twin.snapshots = takeSnapshot([], twin.listener.means, at);
  twin.listener.means.words -= 0.05;
  const stable = growthZone(twin, defaultSettings(), 'en');
  expect(stable.textContent).toMatch(/On November 1, 2026, it would have added help/u);
  expect(stable.textContent).not.toContain('outline grew');
  twin.listener.means.words -= 2;
  expect(growthZone(twin, defaultSettings(), 'en').textContent).toContain('The outline grew most for words.');
});
