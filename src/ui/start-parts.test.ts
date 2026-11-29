// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { MeetingPin } from '../meeting';
import type { MeetingRecord } from '../store';
import { recallCard, startTool } from './start-parts';

const now = new Date(2026, 10, 25, 9);
const record = (pin: Partial<MeetingPin>): MeetingRecord => ({
  id: 'r1', startedAt: now.getTime() - 7_200_000, endedAt: now.getTime() - 3_600_000, language: 'en', mode: 'meeting',
  words: [], checkedPinIds: [],
  pins: [{ id: 'p1', at: now.getTime() - 3_600_000, confidence: 1, kind: 'request', evidence: 'Sam, please bring plates tomorrow.', ...pin } as MeetingPin],
});

describe('bring one back on Start', () => {
  it('shows the task with its day, the original line in its language, and nothing when there is no task', () => {
    const card = recallCard({ records: [record({ who: 'Sam', what: 'bring plates', due: '2026-11-26' })], ownName: 'Sam', uiLanguage: 'ja', now, onDone: async () => true })!;
    expect(card.querySelector('.recall-value')?.textContent).toBe('Bring plates · 明日');
    expect(card.querySelector<HTMLElement>('.recall-value')?.lang).toBe('en');
    expect(card.querySelector<HTMLElement>('.recall-said p')?.lang).toBe('en');
    expect(card.querySelector('.recall-said p')?.textContent).toBe('Sam, please bring plates tomorrow.');
    expect(recallCard({ records: [record({ who: 'Priya', due: '2026-11-26' })], ownName: 'Sam', uiLanguage: 'en', now, onDone: async () => true })).toBeUndefined();
  });

  it('removes the card only after the task is saved as done', async () => {
    const records = [record({ who: 'Sam', what: 'bring plates', due: '2026-11-25' })];
    const onDone = vi.fn(async () => false);
    const host = document.createElement('div');
    const card = recallCard({ records, ownName: 'Sam', uiLanguage: 'en', now, onDone })!;
    host.append(card);
    const done = card.querySelector<HTMLButtonElement>('.recall-done')!;
    done.click();
    await vi.waitFor(() => expect(done.disabled).toBe(false));
    expect(onDone).toHaveBeenCalledWith('r1', 'p1');
    expect(host.contains(card)).toBe(true);
    onDone.mockResolvedValueOnce(true);
    done.click();
    await vi.waitFor(() => expect(host.contains(card)).toBe(false));
  });
});

describe('Start tool links', () => {
  it('opens in place on a plain click and leaves modified clicks to the browser', () => {
    const action = vi.fn();
    const link = startTool('Read a message', 'Paste a message', '#read-message', action);
    expect(link.getAttribute('href')).toBe('#read-message');
    expect(document.createElement('div').appendChild(link)).toBe(link);
    const plain = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(true);
    const modified = new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
    link.dispatchEvent(modified);
    expect(modified.defaultPrevented).toBe(false);
    expect(action).toHaveBeenCalledTimes(1);
    expect(link.getAttribute('aria-labelledby')).toBe('start-tool-read-message');
  });
});
