import { afterEach, expect, it, vi } from 'vitest';
import practice from '../data/practice/en.json';
import everyday from '../data/practice/everyday.en.json';
import { buildTwinSummary } from '../src/ai/recap';
import { instruction } from '../src/ai/prompts';
import { createRouter, type AiTransport } from '../src/ai/routing';

const eligible = { adult: true, outsideRestrictedRegion: true };
const line = practice.rounds[0].lines.find(({ id }) => id === 'r1-5')!;
const summary = buildTwinSummary({ language: 'en', unknownTerms: ['baseline'], missFeatures: ['number'] });

function transport(local: boolean) {
  return {
    configured: true, cloudConfigured: true, online: () => true,
    available: vi.fn(async () => local), prepare: vi.fn(async () => local),
    fetchSettings: vi.fn(async () => ({ enabled: true, model: 'gemini-test' })),
    generate: vi.fn<AiTransport['generate']>(async (request, mode) => {
      const { lines } = JSON.parse(request.text) as { lines: string[] };
      return {
        source: mode === 'only_on_device' ? 'on_device' : 'in_cloud',
        text: JSON.stringify({ lines: lines.map((text, source) => ({ source, text })), glosses: [] }),
      };
    }),
  } satisfies AiTransport;
}

afterEach(() => vi.useRealTimers());

it('keeps practice rules-only without agreement when Nano is unavailable', async () => {
  const sdk = transport(false);
  const ai = createRouter(sdk, () => eligible);
  const practice = ai.createPracticeRecaps(() => summary, false);
  expect(await practice.recap([line.id])).toBeNull();
  expect(sdk.available).toHaveBeenCalledWith('en');
  expect(sdk.fetchSettings).not.toHaveBeenCalled();
  expect(sdk.generate).not.toHaveBeenCalled();
});

it.each([false, true])('uses only the guarded device route when Nano is available (agreement %s)', async (agreed) => {
  const sdk = transport(true);
  const ai = createRouter(sdk, () => eligible);
  const practice = ai.createPracticeRecaps(() => summary, agreed);
  expect(await practice.recap([line.id])).toEqual({
    lines: [{ source: 0, text: line.text }], glosses: [], source: 'on_device',
  });
  expect(sdk.generate).toHaveBeenCalledOnce();
  expect(sdk.generate.mock.calls[0][1]).toBe('only_on_device');
  expect(sdk.fetchSettings).not.toHaveBeenCalled();
  sdk.generate.mockResolvedValueOnce(null);
  expect(await practice.recap([line.id])).toBeNull();
  expect(sdk.generate.mock.calls.every(([, mode]) => mode === 'only_on_device')).toBe(true);
  expect(sdk.fetchSettings).not.toHaveBeenCalled();
});

it('sends only the fixed fictional round and never reads an updated user summary in cloud mode', async () => {
  const sdk = transport(false);
  const ai = createRouter(sdk, () => eligible);
  let current = summary;
  const revised = buildTwinSummary({ language: 'en', unknownTerms: ['sign-off'], missFeatures: ['condition'], shortLines: true });
  const readSummary = vi.fn(() => current);
  sdk.fetchSettings.mockImplementationOnce(async () => {
    current = revised;
    return { enabled: true, model: 'gemini-current' };
  });
  const session = ai.createPracticeRecaps(readSummary, true);
  expect(line.text).toContain('{name}');
  const result = await session.recap([line.id]);
  const expected = JSON.stringify({ lines: practice.rounds[0].lines.map((item) => item.text) });
  expect(result).toMatchObject({ source: 'in_cloud', sentText: expected, lines: [{ source: 0, text: line.text }] });
  expect(result?.sentInstruction).toBe(instruction({ text: expected, lang: 'en', task: 'recap' }));
  expect(sdk.generate).toHaveBeenCalledExactlyOnceWith({ text: expected, lang: 'en', task: 'recap' },
    'only_in_cloud', 'gemini-current', expect.any(AbortSignal));
  expect(readSummary).not.toHaveBeenCalled();
});

it.each([practice, everyday])('keeps the adaptive choice on-device and reuses one fictional cloud request', async (script) => {
  const sdk = transport(false);
  const ai = createRouter(sdk, () => eligible);
  const session = ai.createPracticeRecaps(() => summary, true);
  const [first, second] = script.round3.variants;
  const selectedFromSecond = [second.lines[4], second.lines[0]];
  const out = await session.recap(selectedFromSecond.map(({ id }) => id), { ownName: 'Local Alias' });
  const expected = JSON.stringify({ lines: script.round3.variants.flatMap(({ lines }) => lines.map(({ text }) => text)) });
  expect(out?.sentText).toBe(expected);
  expect(out?.lines).toEqual(selectedFromSecond.map(({ text }, source) => ({ source, text })));
  const other = await session.recap([first.lines[0].id]);
  expect(other?.sentText).toBe(expected);
  expect(sdk.generate.mock.calls.map(([request]) => request.text)).toEqual([expected]);
});

it('prefers a device model that becomes ready during cloud-gate refresh', async () => {
  const sdk = transport(false);
  sdk.fetchSettings.mockImplementationOnce(async () => {
    sdk.available.mockResolvedValue(true);
    return { enabled: true, model: 'gemini-current' };
  });
  const ai = createRouter(sdk, () => eligible);
  const recap = await ai.createPracticeRecaps(() => summary, true).recap([line.id]);
  expect(recap?.source).toBe('on_device');
  expect(recap).not.toHaveProperty('sentText');
  expect(sdk.generate).toHaveBeenCalledOnce();
  expect(sdk.generate.mock.calls[0][1]).toBe('only_on_device');
});

it('rejects unlisted IDs, display text, forged summaries and cloud-gate failures', async () => {
  const sdk = transport(false);
  const ai = createRouter(sdk, () => eligible);
  const agreed = ai.createPracticeRecaps(() => summary, true);
  expect(await agreed.recap([line.id, 'The user gave this spoken answer.'])).toBeNull();
  expect(await agreed.recap([line.text.replace('{name}', 'Private Person')])).toBeNull();
  expect(sdk.generate).not.toHaveBeenCalled();
  expect(sdk.fetchSettings).not.toHaveBeenCalled();
  expect(await agreed.recap([line.id, everyday.rounds[0].lines[0].id])).toBeNull();
  const forgedSdk = transport(true);
  const forged = createRouter(forgedSdk, () => eligible).createPracticeRecaps(() => ({ text: 'An arbitrary payload' }), true);
  expect(await forged.recap([line.id])).toBeNull();
  expect(forgedSdk.generate).not.toHaveBeenCalled();
  const cloudOff = createRouter(sdk, () => ({ ...eligible, outsideRestrictedRegion: false }));
  expect(await cloudOff.createPracticeRecaps(() => summary, true).recap([line.id])).toBeNull();
  expect(sdk.generate).not.toHaveBeenCalled();
});

it('never sends a disclosed practice result after the user leaves during the gate refresh', async () => {
  const sdk = transport(false);
  const ai = createRouter(sdk, () => eligible);
  const session = ai.createPracticeRecaps(() => summary, true);
  sdk.fetchSettings.mockImplementationOnce(async () => {
    session.close();
    return { enabled: true, model: 'gemini-current' };
  });
  expect(await session.recap([line.id])).toBeNull();
  expect(await session.recap([line.id])).toBeNull();
  expect(sdk.generate).not.toHaveBeenCalled();
  const nextSession = ai.createPracticeRecaps(() => summary, false);
  expect(await nextSession.recap([line.id])).toBeNull();
  expect(sdk.generate).not.toHaveBeenCalled();
});

it('propagates cancellation to the pending cloud request and drops a late result', async () => {
  const sdk = transport(false);
  const ai = createRouter(sdk, () => eligible);
  const signal = new AbortController();
  sdk.generate.mockImplementationOnce(async (_request, _mode, _model, providedSignal) => {
    signal.abort();
    expect(providedSignal?.aborted).toBe(true);
    return { source: 'in_cloud', text: JSON.stringify({ lines: [{ source: 0, text: line.text }], glosses: [] }) };
  });
  expect(await ai.createPracticeRecaps(() => summary, true).recap([line.id], {}, signal.signal)).toBeNull();
  expect(sdk.generate).toHaveBeenCalledOnce();
});

it('falls back to rules after a cloud 429 and leaves the gate in cooldown', async () => {
  vi.useFakeTimers();
  const sdk = transport(false);
  sdk.generate.mockRejectedValueOnce({ status: 429 });
  const ai = createRouter(sdk, () => eligible);
  const practice = ai.createPracticeRecaps(() => summary, true);
  expect(await practice.recap([line.id])).toBeNull();
  expect(ai.status().quotaLimited).toBe(true);
  expect(await practice.recap([line.id])).toBeNull();
  expect(sdk.generate).toHaveBeenCalledOnce();
});
