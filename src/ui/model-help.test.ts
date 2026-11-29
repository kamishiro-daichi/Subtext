// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { messages } from '../i18n';
import { createListener } from '../model/listener';
import { lineLoads } from '../model/loads';
import { drawRowHelp, modelRowHelp, sameWording, type RowHelp } from './model-help';

afterEach(() => { document.body.replaceChildren(); });

const pin = () => {
  const row = document.body.appendChild(document.createElement('li'));
  const kind = document.createElement('div');
  kind.className = 'row-kind';
  const what = document.createElement('p');
  what.className = 'row-what';
  what.textContent = 'The order includes 50 cups.';
  row.append(kind, what);
  return row;
};

function help(level: 0 | 2 | 3): RowHelp {
  return {
    decision: { level, threshold: 0.85, probabilities: [0.7, 0.7, 0.8, 0.86], requiresRepair: false,
      likelyLost: { id: 'a', kind: 'number', dimension: 'figures', load: 1, text: '50' } },
    glosses: [{ term: 'sign-off', plain: 'formal approval' }],
    restatement: 'Please wait until Legal approves it.',
  };
}

it('renders H0 and asked-only H1 without requesting model output', () => {
  const rewrite = vi.fn();
  const row = pin();
  const options = { copy: messages.en, lang: 'en', originalLanguage: 'en', rewrite } as const;
  drawRowHelp(row, help(0), options);
  expect(row.dataset.helpLevel).toBe('0');
  drawRowHelp(row, help(0), { ...options, requestedReason: true });
  expect(row.dataset.helpLevel).toBe('1');
  expect(row.querySelector('.row-reason')?.textContent).toContain('figure');
  expect(row.querySelector('.row-restatement')).toBeNull();
  expect(rewrite).not.toHaveBeenCalled();
});

it('names a listening pattern only when the highest-risk dimension has an active early or firm weakness', () => {
  const listener = createListener();
  const text = 'The order includes 50 cups.';
  const number = help(3).decision.likelyLost!;
  const heard = { text, slots: [number], pins: [], backlog: 0 };
  const profile = { enabled: true, listener };
  const row = pin();
  const options = { copy: messages.en, lang: 'en', originalLanguage: 'en' } as const;
  listener.means.figures = 3;
  const render = () => drawRowHelp(row, modelRowHelp(profile, heard, 'en', 'en'), options);
  render();
  expect(row.querySelector('.row-reason')?.textContent).toMatch(/^Watch:/);
  listener.evidence.words.misses = 4;
  render();
  expect(row.querySelector('.row-reason')?.textContent).toMatch(/^Watch:/);
  for (const misses of [1, 4]) {
    listener.evidence.figures.misses = misses;
    render();
    expect(row.querySelector('.row-reason')?.textContent).toMatch(/^Easy to lose:/);
  }
  listener.feedback.figures.weakness = -1;
  render();
  expect(row.querySelector('.row-reason')?.textContent).toMatch(/^Watch:/);
});

it('explains a phrase once, with the dictionary gloss, including for a named practice speaker', () => {
  const listener = createListener();
  listener.means.words = 4;
  const text = "I'm easy, wherever you like.";
  const heard = { text, slots: lineLoads(text, 'en', []), pins: [], backlog: 0 };
  for (const speaker of [undefined, 'Leo']) {
    const help = modelRowHelp({ listener, enabled: true }, { ...heard, speaker }, 'en', 'en');
    const row = pin();
    row.querySelector('.row-what')!.textContent = text;
    const rewrite = vi.fn();
    drawRowHelp(row, help, { copy: messages.en, lang: 'en', originalLanguage: 'en', rewrite });
    expect(row.querySelector('.row-gloss')?.textContent).toContain('any of the choices works for me');
    expect(row.querySelector('.row-reason, .row-restatement')).toBeNull();
    expect(row.textContent?.match(/I'm easy/gi)).toHaveLength(2);
    expect(row.querySelector('.row-gloss')!.textContent!.split(/\\s+/u).length).toBeLessThanOrEqual(14);
    expect(rewrite).not.toHaveBeenCalled();
  }
});

it('compares word multisets after expanding contractions, regardless of order', () => {
  expect(sameWording("We won't book a cab unless it's pouring.", 'Unless it is pouring, we will not book a cab.', 'en')).toBe(true);
  expect(sameWording('The cat and the dog', 'The cat and cat cat', 'en')).toBe(false);
  expect(sameWording('Leave by five on Friday', 'Leave by five this Friday', 'en')).toBe(true);
});

it('keeps identical rules or machine wording out of the visible restatement', async () => {
  const listener = createListener();
  listener.means.m = 3;
  const text = 'Sam, should we leave at seven thirty?';
  const heard = { text, slots: lineLoads(text, 'en', []), pins: [], backlog: 0 };
  const help = modelRowHelp({ listener, enabled: true }, heard, 'en', 'en');
  expect(help.decision.level).toBe(3);
  expect(help.restatement).toBeUndefined();
  const row = pin();
  const onSource = vi.fn();
  drawRowHelp(row, help, { copy: messages.en, lang: 'en', originalLanguage: 'en', onSource,
    rewrite: async () => ({ text: 'SAM — should we leave at seven thirty!', source: 'on_device' }) });
  await Promise.resolve();
  expect(row.querySelector<HTMLElement>('.row-restatement')?.hidden).toBe(true);
  expect(onSource).not.toHaveBeenCalled();
});

it('renders glossary-only H2 and requests a verified rewrite only for H3', async () => {
  const rewrite = vi.fn(async () => ({ text: 'Only publish after Legal approves it.',
    source: 'in_cloud' as const, sentText: 'fictional bundle', sentInstruction: 'fixed instruction' }));
  const row = pin();
  const options = { copy: messages.en, lang: 'en', originalLanguage: 'en', rewrite } as const;
  drawRowHelp(row, help(2), options);
  expect(row.querySelector('.row-gloss')?.textContent).toContain('sign-off');
  expect(rewrite).not.toHaveBeenCalled();
  drawRowHelp(row, help(3), options);
  expect(row.querySelector('.row-restatement')?.textContent).toBe('Please wait until Legal approves it.');
  expect(rewrite).toHaveBeenCalledOnce();
  await Promise.resolve();
  expect(row.querySelector('.row-restatement')?.textContent).toContain('Cloud AI');
  expect(row.querySelector('.row-restatement pre')?.textContent).toBe('fictional bundle');
});

it('offers an automatic repair beside H3 only while the hint is below the target', () => {
  const row = pin();
  const onRepair = vi.fn();
  const options = { copy: messages.en, lang: 'en', originalLanguage: 'en', onRepair } as const;
  const overloaded = help(3);
  overloaded.original = 'The order includes 50 cups.';
  overloaded.decision = { ...overloaded.decision, probabilities: [0.7, 0.7, 0.8, 0.82], requiresRepair: true };
  drawRowHelp(row, overloaded, options);
  const disclosure = row.querySelector<HTMLDetailsElement>('.row-restatement details.automatic-repair')!;
  expect(disclosure.open).toBe(false);
  disclosure.open = true;
  expect(disclosure.querySelector('.repair-phrase')?.textContent).toBe('You mean 50?');
  disclosure.querySelector<HTMLButtonElement>('.repair-controls button')?.click();
  expect(onRepair).toHaveBeenCalledExactlyOnceWith(overloaded.decision.likelyLost, true);
  drawRowHelp(row, help(3), options);
  expect(row.querySelector('.automatic-repair')).toBeNull();
});
