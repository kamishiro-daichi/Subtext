import { describe, expect, it, vi } from 'vitest';
import { addsPressure, checkIntent, extractIntent, tryVerifiedRewrite, verifyPins, verifyRewind, verifyRewrite } from './index';

const context = { now: new Date(2026, 10, 25, 12), ownName: 'Alex', registeredNames: ['Mika', 'Jon'] };
const response = (...lines: string[]) => JSON.stringify({ lines });

describe('intent verification', () => {
  it('extracts dates, names, quantities and negation from source text', () => {
    const original = 'Mika, please send 1,000 copies by tomorrow. Do not publish the draft.';
    const slots = extractIntent(original, 'en', context);
    expect(slots).toMatchObject({ who: ['mika'], due: ['2026-11-26'], numbers: [1000], names: ['mika'] });
    expect(slots.negation).toEqual(['do not publish the draft']);
  });

  it('accepts layout and wording changes that preserve the same facts', () => {
    const original = 'Please utilize 1k copies by tomorrow.';
    expect(verifyRewrite(response('- Use 1,000 copies', 'by tomorrow.'), original, 'en', context))
      .toEqual(['- Use 1,000 copies', 'by tomorrow.']);
    expect(checkIntent('明日までに三割を送付してください。', '明日までに30%を送って。', 'ja', context).passed).toBe(true);
  });

  it('rejects number, unit, name, date, action, and polarity changes', () => {
    expect(checkIntent('Pay $5 by tomorrow.', 'Pay €5 by tomorrow.', 'en', context).passed).toBe(false);
    expect(checkIntent('Mika, please send 1k copies.', 'Jon, please send 1k copies.', 'en', context).mismatches)
      .toContain('names');
    expect(checkIntent('Please send by EOD.', 'Please send today.', 'en', context).passed).toBe(false);
    expect(checkIntent('Please send by tomorrow.', 'Please send by Friday.', 'en', context).mismatches).toContain('due');
    expect(checkIntent('Use 45 units.', 'Use 54 units.', 'en', context).mismatches).toContain('numbers');
    expect(checkIntent('Do not send the draft. Archive the report.', 'Send the draft. Do not archive the report.', 'en', context).mismatches)
      .toContain('negation');
    expect(checkIntent('Send only if Legal approves.', 'Send if Legal approves.', 'en', context).mismatches).toContain('condition');
    expect(checkIntent('Share it with US staff.', 'Share it with us staff.', 'en', context).passed).toBe(false);
    expect(checkIntent('署名する場合だけ共有してください。', '署名しない場合だけ共有してください。', 'ja', context).passed).toBe(false);
  });

  it('rejects dropped, added or fused rewind ideas', () => {
    const original = ['The review budget is 12,000 dollars.', 'Do not publish the baseline.'];
    expect(verifyRewind(response(...original), original, 'en', context)).toBeTruthy();
    expect(verifyRewind(response(original[0]), original, 'en', context)).toBeNull();
    expect(verifyRewind(response(original.join(' ')), original, 'en', context)).toBeNull();
    expect(verifyRewind(response(...original, 'The document is public.'), original, 'en', context)).toBeNull();
  });

  it('retries a mismatch only once and returns the verified result', async () => {
    const generate = vi.fn<(attempt: number) => Promise<{ text: string; source: 'on_device' } | null>>()
      .mockResolvedValueOnce({ text: response('Share 16 copies.'), source: 'on_device' })
      .mockResolvedValue({ text: response('Share 15 copies.'), source: 'on_device' });
    const result = await tryVerifiedRewrite('Please share 15 copies.', 'en', generate, context);
    expect(result).toMatchObject({ status: 'pass', lines: ['Share 15 copies.'], attempts: 2 });
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('rejects both mismatches without displaying generated text', async () => {
    const generate = vi.fn().mockResolvedValue({ text: response('Please dismiss the warning.') });
    await expect(tryVerifiedRewrite('Do not dismiss the warning.', 'en', generate, context))
      .resolves.toEqual({ status: 'fail', attempts: 2 });
    expect(generate).toHaveBeenCalledTimes(2);
  });
});

describe('pin verification', () => {
  const source = 'Ms. Vale, could you send the vendor estimate by next Friday?';
  const pins = (...items: Record<string, unknown>[]) => JSON.stringify({ pins: items });

  it('validates an exact evidence span and rule-grounded slots', () => {
    const raw = pins({ kind: 'request', evidence: source, who: 'Vale', what: 'Send the vendor estimate', due: 'next Friday' });
    expect(verifyPins(raw, source, 'en', context)).toMatchObject([
      { kind: 'request', evidence: source, who: 'Ms. Vale', what: 'send the vendor estimate', due: '2026-12-04' },
    ]);
  });

  it('rejects unrelated cues, fabricated facts or evidence, and shape changes', () => {
    expect(verifyPins(pins({ kind: 'request', evidence: 'send the rival estimate' }), source, 'en', context)).toBeNull();
    expect(verifyPins(pins({ kind: 'condition', evidence: source }), source, 'en', context)).toBeNull();
    expect(verifyPins(pins({ kind: 'request', evidence: source, due: 'today' }), source, 'en', context)).toBeNull();
    expect(verifyPins(pins({ kind: 'request', evidence: source, who: 'Mr. Vale' }), source, 'en', context)).toBeNull();
    expect(verifyPins(pins({ kind: 'deadline', evidence: 'next Friday', command: 'send' }), source, 'en', context)).toBeNull();
    expect(verifyPins(pins({ kind: 'number', evidence: '3割', numbers: [3] }), '予算を3割増やす。', 'ja', context)).toBeNull();
    expect(verifyPins(pins({ kind: 'number', evidence: '3割', numbers: [0.3] }), '予算を3割増やす。', 'ja', context))
      .toMatchObject([{ kind: 'number', numbers: [0.3] }]);
  });
});

it('compares a rewritten clock as one value, including the minute and the spoken period', () => {
  expect(checkIntent('Meet us at 7 p.m.', 'Meet us at 19:00.', 'en').passed).toBe(true);
  expect(checkIntent('Meet us at seven thirty.', 'Meet us at seven fifteen.', 'en').mismatches).toContain('clocks');
});

describe('pressure check (THEORY I4)', () => {
  it('rejects a restatement that adds urgency or threat words', () => {
    expect(addsPressure('Please send the report by Friday.', 'Send the report by Friday immediately.', 'en')).toBe(true);
    expect(addsPressure('This is urgent: send it by Friday.', 'Urgent: send it by Friday.', 'en')).toBe(false);
    expect(addsPressure('金曜までに送ってください', '至急、金曜までに送ってください', 'ja')).toBe(true);
    expect(verifyRewrite(JSON.stringify({ lines: ['Send the report by Friday, right now.'] }),
      'Please send the report by Friday.', 'en')).toBeNull();
  });
});
