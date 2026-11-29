import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTwinSummary, verifyRecap } from '../src/ai/recap';
import { isDeviceModelAvailable } from '../src/ai/guard';
import { createRouter, type AiTransport } from '../src/ai/routing';
import { prepareCloudReview } from '../src/ai/redaction';
import { dictionary } from '../src/dict';

const audience = { adult: true, outsideRestrictedRegion: true };
const original = 'The baseline stays at 25 percent.';
const fictional = 'The release starts when the review finishes.';
const reply = (text: string, source = 0) => JSON.stringify({ lines: [{ source, text }], glosses: [] });
const summary = buildTwinSummary({ language: 'en', missFeatures: ['number'], unknownTerms: ['baseline'] });

function transport(overrides: Partial<AiTransport> = {}) {
  const generate = vi.fn<AiTransport['generate']>(async (request, mode) => {
    const source = mode === 'only_on_device' ? 'on_device' : 'in_cloud';
    if (request.task === 'recap') {
      const { lines } = JSON.parse(request.text) as { lines: string[] };
      return { text: reply(lines[0]), source };
    }
    const text = request.task === 'term' ? '{"hint1":"Think of a first run.","hint2":"Try it at small scale.","meaning":"Trial run"}'
      : '{"lines":["Please send the notes."]}';
    return { text, source };
  });
  return {
    configured: true, cloudConfigured: true, online: () => true,
    available: vi.fn(async () => true), prepare: vi.fn(async () => true),
    fetchSettings: vi.fn(async () => ({ enabled: true, model: 'gemini-test' })),
    generate, ...overrides,
  } satisfies AiTransport;
}

afterEach(() => { vi.unstubAllGlobals(); });

it('builds a reproducible summary from dictionary entries and behaviour keys only', () => {
  const options = {
    language: 'en', missFeatures: ['number', 'condition'],
    unknownTerms: [...dictionary('en').map(({ term }) => term), 'Fictional Private Name'],
    shortLines: true, annotateHardWords: true,
  } as const;
  const first = buildTwinSummary(options);
  const second = buildTwinSummary({ ...options, unknownTerms: [...options.unknownTerms].reverse() });
  expect(first).toEqual(second);
  expect(first.text.split(/\s+/u).length).toBeLessThanOrEqual(60);
  expect(first.text).toContain('The listener often loses track of numbers, conditions and negation.');
  expect(first.text).toContain('Prefer short lines.');
  expect(first.text).not.toContain('Private Name');
  expect(Object.isFrozen(first)).toBe(true);
});

it('verifies each recap independently and requires anchored glossary terms', () => {
  const result = verifyRecap(JSON.stringify({
    lines: [{ source: 0, text: 'The baseline stays at 25%.' }],
    glosses: [{ term: 'Baseline', plain: 'Starting value for comparison' }],
  }), [original], 'en');
  expect(result?.lines[0]).toEqual({ source: 0, text: 'The baseline stays at 25%.' });
  const ungrounded = JSON.stringify({ ...result, glosses: [{ term: 'base', plain: 'Starting value' }] });
  expect(verifyRecap(ungrounded, [original], 'en')).toBeNull();
  expect(verifyRecap(reply(original, 2), [original], 'en')).toBeNull();
});

it.each([
  ['The baseline stays at 20 percent.', original],
  ['Avery, please send the notes by Friday.', 'Mika, please send the notes by Friday.'],
  ['Please share the notes by Monday.', 'Please share the notes by Friday.'],
  ['We ship if Legal approves.', 'We ship only if Legal approves.'],
  ['Do publish the draft.', 'Do not publish the draft.'],
])('rejects a recap when the meaning changes: %s', (changed, source) => {
  expect(verifyRecap(reply(changed), [source], 'en', { registeredNames: ['Avery', 'Mika'] })).toBeNull();
});

describe('recap routing', () => {
  it.each([undefined, 'downloadable', 'downloading', 'unavailable'])('skips real recap inference when Nano is %s', async (state) => {
    vi.stubGlobal('window', state === undefined ? {} : { LanguageModel: { availability: async () => state } });
    const sdk = transport({ available: isDeviceModelAvailable });
    const router = createRouter(sdk, () => audience);
    expect(await router.recap([original], 'en', summary)).toBeNull();
    expect(sdk.generate).not.toHaveBeenCalled();
    expect(sdk.fetchSettings).not.toHaveBeenCalled();
  });

  it('keeps a real summary out of all cloud-capable routes', async () => {
    const sdk = transport();
    const router = createRouter(sdk, () => audience, { en: [fictional] });
    await router.refresh();
    expect(router.status().cloudAllowed).toBe(true);
    expect(await router.recap([original], 'en', summary)).toMatchObject({ source: 'on_device' });
    expect(await router.demoRecap([fictional], 'en', 'alex')).toMatchObject({ source: 'in_cloud' });
    expect(await router.term('idempotency', 'en')).toMatchObject({ source: 'in_cloud' });
    const preview = prepareCloudReview('Please send the notes.')!;
    expect(await router.ownCloud(preview, 'en')).toMatchObject({ source: 'in_cloud' });
    expect(await router.ownDevice('Please send the notes.', 'en')).toMatchObject({ source: 'on_device' });
    const calls = vi.mocked(sdk.generate).mock.calls;
    expect(calls.map(([{ task }, mode]) => [task, mode])).toEqual([
      ['recap', 'only_on_device'], ['recap', 'prefer_on_device'], ['term', 'prefer_on_device'],
      ['rewrite', 'only_in_cloud'], ['rewrite', 'only_on_device'],
    ]);
    expect(JSON.parse(calls[0][0].text)).toEqual({ lines: [original], summary: summary.text });
    for (const [request] of calls.slice(1)) expect(JSON.stringify(request)).not.toContain(summary.text);
  });

  it('rejects modified demo text, arbitrary personas and forged summaries', async () => {
    const sdk = transport();
    const router = createRouter(sdk, () => audience, { en: [fictional] });
    expect(await router.demoRecap([fictional + ' Extra.'], 'en', 'alex')).toBeNull();
    expect(await router.demoRecap([fictional], 'en', summary.text as 'alex')).toBeNull();
    expect(await router.recap([original], 'en', { text: summary.text })).toBeNull();
    expect(sdk.generate).not.toHaveBeenCalled();
  });

  it('discards even well-shaped cloud output from a real recap', async () => {
    const sdk = transport({ generate: vi.fn<AiTransport['generate']>(async () => ({ text: reply(original), source: 'in_cloud' })) });
    const router = createRouter(sdk, () => audience);
    expect(await router.recap([original], 'en', summary)).toBeNull();
    expect(sdk.generate).toHaveBeenCalledOnce();
    expect(sdk.fetchSettings).not.toHaveBeenCalled();
  });

  it('retries a mismatch once on the same private route then falls back', async () => {
    const sdk = transport({ generate: vi.fn<AiTransport['generate']>(async () => ({ text: reply('The baseline drops to 15 percent.'), source: 'on_device' })) });
    const router = createRouter(sdk, () => audience);
    expect(await router.recap([original], 'en', summary)).toBeNull();
    expect(vi.mocked(sdk.generate).mock.calls.map(([, mode]) => mode)).toEqual(['only_on_device', 'only_on_device']);
  });
});
