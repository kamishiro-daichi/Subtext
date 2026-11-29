// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { chooseRepair } from '../model/repair';
import { drawAutomaticRepair, renderRepair, type RepairSlot } from './repair';

const repaired: RepairSlot = {
  id: 'one', kind: 'correction', dimension: 'changes', load: 1, text: 'sixteen', previous: 'sixty',
};

it('keeps the lost slot grounded while asking about a corrected value', () => {
  expect(chooseRepair(repaired, 'en', 'Actually, sixteen.')).toEqual({ kind: 'offer', text: 'You mean sixteen?' });
  expect(chooseRepair(repaired, 'en', 'Sorry, a correction.')).toEqual({ kind: 'restricted', text: 'Sorry, what did that change to?' });
});

it('keeps an explicit condition and its negation in the question', () => {
  expect(chooseRepair({ ...repaired, kind: 'condition', text: 'unless Finance says yes' }, 'en', 'Wait unless Finance says yes.').text).toBe(
    'Just to check: unless Finance says yes?',
  );
});

it('reports one repair outcome and focuses its result', () => {
  const onOutcome = vi.fn();
  const panel = renderRepair(repaired, 'ja', 'en', onOutcome, 'Actually, sixteen.');
  document.body.append(panel);
  try {
    const [gotIt, stillLost] = panel.querySelectorAll('button');
    expect(gotIt.textContent).toBe('聞き返して分かった');
    expect(panel.querySelector('blockquote')?.lang).toBe('en');
    gotIt.click();
    stillLost.click();
    expect(onOutcome).toHaveBeenCalledExactlyOnceWith(true);
    expect(document.activeElement).toBe(panel.querySelector('[role="status"]'));
    expect(panel.querySelector('[role="status"]')?.textContent).toBe('聞き返して確認できました。');
  } finally {
    panel.remove();
  }
});

it('asks for the replacement first when the most difficult figure was superseded', () => {
  expect(chooseRepair({ id: 'figure', kind: 'number', dimension: 'figures', load: 1, text: '30 percent',
    supersededBy: '35 percent' }, 'en', 'Not 30 percent. Use 35 percent.').text).toBe('You mean 35 percent?');
});

it('can offer an automatic phrase without crowding the closed ledger row', () => {
  const row = document.createElement('li');
  const onOutcome = vi.fn();
  const panel = drawAutomaticRepair(row, repaired, 'en', 'en', onOutcome, 'Now sixteen.')!;
  expect(panel.open).toBe(false);
  expect(panel.querySelector('summary')?.textContent).toBe('Try asking');
  panel.open = true;
  panel.querySelector<HTMLButtonElement>('.repair-controls button')?.click();
  expect(onOutcome).toHaveBeenCalledExactlyOnceWith(repaired, true);
  expect(drawAutomaticRepair(row, repaired, 'en', 'en', onOutcome, 'Now sixteen.')).toBe(panel);
  expect(panel.open).toBe(true);
  drawAutomaticRepair(row, undefined, 'en', 'en', onOutcome, '');
  expect(row.querySelector('.automatic-repair')).toBeNull();
});
