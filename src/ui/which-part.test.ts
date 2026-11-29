// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import type { Slot } from '../model/loads';
import { renderWhichPart } from './which-part';

it('offers only grounded row fields and records a selected part once while showing help', () => {
  const onLost = vi.fn();
  const slots: Slot[] = [
    { id: 'one', kind: 'date', dimension: 'figures', load: 1, text: 'Friday', value: '2026-11-27' },
    { id: 'two', kind: 'number', dimension: 'figures', load: 1, text: '20 tickets', value: 20 },
    { id: 'three', kind: 'name', dimension: 'pace', load: 0, text: 'Jordan' },
    { id: 'four', kind: 'condition', dimension: 'logic', load: 1, text: 'if the office opens' },
  ];
  const section = renderWhichPart({ slots, onLost }, 'en', 'en', 'Jordan, bring 20 tickets by Friday.', {
    who: 'Jordan', what: 'Bring 20 tickets', when: 'Friday', figures: [20],
  })!;
  const controls = [...section.querySelectorAll('button')];
  expect(controls.map((control) => control.getAttribute('aria-label'))).toEqual([
    'I lost this: who, Jordan', 'I lost this: what was meant, Bring 20 tickets',
    'I lost this: the date, Friday', 'I lost this: the figure, 20 tickets',
  ]);
  expect(controls.map((control) => control.textContent)).toEqual(['“Jordan”', 'The meaning', '“Friday”', '“20 tickets”']);
  controls[2].click();
  controls[2].click();
  expect(onLost).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'one', kind: 'date' }));
  expect(controls[2].getAttribute('aria-pressed')).toBe('true');
  expect(section.querySelector('[role="status"]')?.textContent).toBe('the date: 2026-11-27');
});

it('explains an offline term without sending the spoken line anywhere', () => {
  const slots: Slot[] = [{ id: 'word', kind: 'word', dimension: 'words', load: 0.4, termId: 'en:044', text: 'baseline' }];
  const onLost = vi.fn();
  const section = renderWhichPart({ slots, onLost }, 'ja', 'en', 'Check the baseline.')!;
  section.querySelector('button')?.click();
  expect(onLost).toHaveBeenCalledOnce();
  const help = section.querySelector('[role="status"]');
  expect(help?.querySelector('bdi')?.lang).toBe('en');
  expect(help?.textContent).toBe('the starting point you compare changes against');
});


it('identifies the old figure and explains which value replaced it', () => {
  const onLost = vi.fn();
  const slots: Slot[] = [{ id: 'number:0', kind: 'number', dimension: 'figures', load: 1, text: '30 percent',
    value: 0.3, supersededBy: '35 percent' }];
  const section = renderWhichPart({ slots, onLost }, 'en', 'en', 'Noise fell by 30 percent. I meant 35 percent.')!;
  const prior = section.querySelector('button')!;
  expect(prior.getAttribute('aria-label')).toBe('I lost this: the previous value, 30 percent');
  prior.click();
  expect(section.querySelector('[role="status"]')?.textContent).toBe('That changed to 35 percent');
  expect(onLost).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ dimension: 'figures', supersededBy: '35 percent' }));
});
