import { describe, expect, it } from 'vitest';
import type { Pin } from '../rules';
import { chooseHelp, displayedHelp, HELP_TARGETS, lineStakes, shouldAsk } from './help';
import { createListener } from './listener';
import type { Slot } from './loads';

const word: Slot = { id: 'term', kind: 'word', dimension: 'words', text: 'word', load: 1.4 };
const number: Slot = { id: 'figure', kind: 'number', dimension: 'figures', text: '12', load: 1.4 };
const user = (m: number, q = 100) => {
  const listener = createListener();
  listener.means.m = m;
  for (const key of Object.keys(listener.precision) as (keyof typeof listener.precision)[]) listener.precision[key] = q;
  return listener;
};

describe('just-enough help', () => {
  it('selects the smallest sufficient level and tests the identical H0 and H1 probabilities', () => {
    const easy = chooseHelp(user(-3), [number]);
    const gloss = chooseHelp(user(-1.3), [word]);
    const restatement = chooseHelp(user(-1.3), [number]);
    expect([easy.level, gloss.level, restatement.level]).toEqual([0, 2, 3]);
    expect(gloss.probabilities[0]).toBe(gloss.probabilities[1]);
    expect(gloss.probabilities[1]).toBeLessThan(gloss.threshold);
    expect(gloss.probabilities[2]).toBeGreaterThanOrEqual(gloss.threshold);
    expect(restatement.probabilities[2]).toBeLessThan(restatement.threshold);
    expect(restatement.probabilities[3]).toBeGreaterThanOrEqual(restatement.threshold);
    expect(restatement.requiresRepair).toBe(false);
    expect(restatement.likelyLost).toBe(number);
    expect(chooseHelp(user(2), [number], { stakes: 0.6 }).requiresRepair).toBe(true);
    expect(chooseHelp(user(2), []).level).toBe(0);
  });

  it('chooses help per slot, preserving joint probabilities for the whole row', () => {
    const listener = user(-2.4);
    const decision = chooseHelp(listener, [number, word, number]);
    expect(chooseHelp(listener, [number]).level).toBe(0);
    expect(chooseHelp(listener, [word]).level).toBe(0);
    expect(decision.level).toBe(0);
    expect(decision.probabilities[0]).toBeLessThan(decision.threshold);
  });

  it('suggests asking by value of information (stakes times plain miss above the cost), using posterior means', () => {
    const listener = user(2);
    expect(chooseHelp(listener, [number], { stakes: 0.3 }).requiresRepair).toBe(false);
    expect(chooseHelp(listener, [number], { stakes: 0.6 }).requiresRepair).toBe(true);
    const uncertain = user(-1, 0.01);
    const decision = chooseHelp(uncertain, [number], { stakes: 0.6 });
    expect(decision.probabilities[3]).toBeLessThan(0.6);
    expect(decision.requiresRepair).toBe(false);
  });

  it('asks more readily when a line is addressed to the user, and rarely on small talk', () => {
    expect(shouldAsk(1, 0.3)).toBe(true);
    expect(shouldAsk(0.6, 0.3)).toBe(false);
    expect(shouldAsk(0.3, 0.7)).toBe(false);
    expect(shouldAsk(0.3, 0.95)).toBe(false);
    expect(shouldAsk(0.6, 0.4)).toBe(false);
  });

  it('shows H1 when the listener asks for a reason on an H0 row without raising the chosen policy level', () => {
    const auto = chooseHelp(user(-3), [word]);
    expect(auto.level).toBe(0);
    expect(displayedHelp(auto, false)).toBe(0);
    expect(displayedHelp(auto, true)).toBe(1);
    expect(displayedHelp(chooseHelp(user(-3), []), true)).toBe(0);
    expect(displayedHelp(chooseHelp(user(-1.3), [word]), true)).toBe(2);
  });

  it('never lowers the chosen level as stakes or uncertainty increase, including for positive logits', () => {
    for (const m of [-3, -2.5, -2, -1.7, -1, 0, 2]) {
      for (const slots of [[word], [number], [number, word]]) {
        for (const target of Object.values(HELP_TARGETS)) {
          const levels = ([0.3, 0.6, 1] as const).map((stakes) => chooseHelp(user(m), slots, { target, stakes }).level);
          expect(levels[0]).toBeLessThanOrEqual(levels[1]);
          expect(levels[1]).toBeLessThanOrEqual(levels[2]);
          const precise = chooseHelp(user(m), slots, { target, backlog: 0.4 });
          const uncertain = chooseHelp(user(m, 0.5), slots, { target, backlog: 0.4 });
          expect(uncertain.level).toBeGreaterThanOrEqual(precise.level);
        }
      }
    }
  });

  it('derives stakes from addressed questions and figures or deadlines in a request', () => {
    const request: Pin = { kind: 'request', evidence: 'Send a note', confidence: 1 };
    const date: Pin = { kind: 'deadline', evidence: 'Send by Monday', dueText: 'Monday', confidence: 1 };
    const question: Pin = { kind: 'question_to_me', evidence: 'Sam, can you do it?', who: 'Sam', confidence: 1 };
    expect(lineStakes([date])).toBe(0.3);
    expect(lineStakes([request, date])).toBe(0.6);
    expect(lineStakes([{ ...request, dueText: 'Monday', who: 'Sam' }], 'sam')).toBe(1);
    expect(lineStakes([question])).toBe(1);
    expect(lineStakes([{ ...question, uncertain: true }])).toBe(0.3);
  });
});
