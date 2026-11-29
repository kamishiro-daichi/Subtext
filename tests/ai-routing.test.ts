import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';
import { deleteApp, initializeApp } from 'firebase/app';
import { canUseCloud, deviceOnlyRequest, isDeviceModelAvailable, type Audience } from '../src/ai/guard';
import { prepareCloudReview } from '../src/ai/redaction';
import { createRouter, type AiResult, type AiTransport } from '../src/ai/routing';

const ELIGIBLE: Audience = { adult: true, outsideRestrictedRegion: true };
const FIXTURE = 'Can Mika send the fictional estimate?';
const PINS: AiResult = { text: '{"pins":[]}', source: 'on_device' };
const REWRITE: AiResult = { text: '{"lines":["Send the estimate."]}', source: 'in_cloud' };
const HINT: AiResult = { text: '{"hint1":"One","hint2":"Two","meaning":"Three"}', source: 'in_cloud' };

function transport(overrides: Partial<AiTransport> = {}) {
  return {
    configured: true,
    cloudConfigured: true,
    online: vi.fn(() => true),
    available: vi.fn(async () => true),
    prepare: vi.fn(async () => true),
    fetchSettings: vi.fn(async () => ({ enabled: true, model: 'gemini-test' })),
    generate: vi.fn<AiTransport['generate']>(async () => PINS),
    ...overrides,
  } satisfies AiTransport;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('cloud gate', () => {
  const gate = { ...ELIGIBLE, online: true, remoteEnabled: true };
  it('requires all four conditions', () => {
    expect(canUseCloud(gate)).toBe(true);
    for (const key of Object.keys(gate) as (keyof typeof gate)[]) {
      expect(canUseCloud({ ...gate, [key]: false })).toBe(false);
    }
  });

  it('does not use stale settings or call a cloud-capable model after a refresh failure', async () => {
    vi.useFakeTimers();
    const sdk = transport({ available: vi.fn(async () => false) });
    const router = createRouter(sdk, () => ELIGIBLE, { en: [FIXTURE] });
    await router.refresh();
    expect(router.status().cloudAllowed).toBe(true);
    vi.setSystemTime(Date.now() + 60_001);
    const fetch = vi.mocked(sdk.fetchSettings);
    fetch.mockRejectedValueOnce(new Error('Offline settings'));
    expect(await router.demo(FIXTURE, 'en', 'pins')).toBeNull();
    expect(router.status().cloudAllowed).toBe(false);
    expect(sdk.generate).not.toHaveBeenCalled();
  });

  it('reports offline, unconfirmed and disabled separately without inference', async () => {
    let audience = { ...ELIGIBLE, adult: false };
    const online = vi.fn(() => false);
    const sdk = transport({ online });
    const router = createRouter(sdk, () => audience);
    expect(router.status().cloudBlock).toBe('offline');
    online.mockReturnValue(true);
    expect(router.status().cloudBlock).toBe('confirmation');
    audience = ELIGIBLE;
    expect(router.status().cloudBlock).toBe('disabled');
    await router.refresh();
    expect(router.status().cloudBlock).toBeNull();
    expect(sdk.generate).not.toHaveBeenCalled();
  });

  it('can check device availability without initializing or invoking a model', async () => {
    const available = vi.fn(async () => false);
    const sdk = transport({ available });
    const router = createRouter(sdk, () => ELIGIBLE);
    expect(await router.deviceAvailable('en')).toBe(false);
    available.mockResolvedValueOnce(true);
    expect(await router.deviceAvailable('ja')).toBe(true);
    expect(available.mock.calls).toEqual([['en'], ['ja']]);
    expect(sdk.prepare).not.toHaveBeenCalled();
    expect(sdk.generate).not.toHaveBeenCalled();
    expect(sdk.fetchSettings).not.toHaveBeenCalled();
  });

  it('checks eligibility again after awaiting Remote Config', async () => {
    let audience = ELIGIBLE;
    const sdk = transport({ available: vi.fn(async () => false) });
    vi.mocked(sdk.fetchSettings).mockImplementation(async () => {
      audience = { ...ELIGIBLE, outsideRestrictedRegion: false };
      return { enabled: true, model: 'gemini-test' };
    });
    const router = createRouter(sdk, () => audience, { en: [FIXTURE] });
    expect(await router.demo(FIXTURE, 'en', 'pins')).toBeNull();
    expect(sdk.generate).not.toHaveBeenCalled();
  });
});

describe('meeting routing', () => {
  it.each(['downloadable', 'downloading', 'unavailable', 'unexpected'])('requires exact available, not %s', async (value) => {
    vi.stubGlobal('window', { LanguageModel: { availability: async () => value } });
    const sdk = transport({ available: isDeviceModelAvailable });
    const router = createRouter(sdk, () => ELIGIBLE);
    expect(await router.meeting('A private utterance', 'en', 'pins')).toBeNull();
    expect(await router.meeting('A private utterance', 'en', 'rewind')).toBeNull();
    expect(sdk.generate).not.toHaveBeenCalled();
    expect(sdk.fetchSettings).not.toHaveBeenCalled();
  });

  it('makes no inference call when window or LanguageModel is absent or the probe fails', async () => {
    const sdk = transport({ available: isDeviceModelAvailable });
    const router = createRouter(sdk, () => ELIGIBLE);
    for (const window of [undefined, {}, { LanguageModel: { availability: vi.fn().mockRejectedValue(new Error()) } }]) {
      vi.stubGlobal('window', window);
      expect(await router.meeting('A private utterance', 'ja', 'rewind')).toBeNull();
    }
    expect(sdk.generate).not.toHaveBeenCalled();
  });

  it('uses the same language options for the availability preflight and accepts only on-device responses', async () => {
    const availability = vi.fn(async () => 'available');
    vi.stubGlobal('window', { LanguageModel: { availability } });
    const sdk = transport({ available: isDeviceModelAvailable });
    const router = createRouter(sdk, () => ELIGIBLE);
    expect(await router.meeting('A private utterance', 'ja', 'pins')).toEqual(PINS);
    expect(availability).toHaveBeenCalledWith({
      expectedInputs: [{ type: 'text', languages: ['ja'] }],
      expectedOutputs: [{ type: 'text', languages: ['ja'] }],
    });
    expect(sdk.generate).toHaveBeenCalledWith(expect.objectContaining({ lang: 'ja' }), 'only_on_device', undefined);
    vi.mocked(sdk.generate).mockResolvedValueOnce({ ...PINS, source: 'in_cloud' });
    expect(await router.meeting('A private utterance', 'ja', 'pins')).toBeNull();
    expect(sdk.fetchSettings).not.toHaveBeenCalled();
  });

  it('blocks the real Firebase SDK cloud fallback before fetch when the adapter is absent', async () => {
    vi.stubGlobal('window', {});
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const app = initializeApp({ apiKey: 'test', appId: 'test', projectId: 'test' }, 'guard-regression');
    try {
      const service = getAI(app, { backend: new GoogleAIBackend() });
      const model = getGenerativeModel(service, { mode: InferenceMode.ONLY_ON_DEVICE });
      await expect(model.generateContent('Fictional test text', deviceOnlyRequest())).rejects.toMatchObject({ name: 'AbortError' });
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      await deleteApp(app);
    }
  });
});

describe('eligible data routes', () => {
  it('sends only allowlisted demo lines and uses prefer-on-device with the configured cloud model', async () => {
    const sdk = transport();
    const router = createRouter(sdk, () => ELIGIBLE, { en: [FIXTURE] });
    expect(await router.demo(FIXTURE + ' Surprise input.', 'en', 'pins')).toBeNull();
    expect(await router.demo(FIXTURE, 'ja', 'pins')).toBeNull();
    expect(sdk.generate).not.toHaveBeenCalled();
    expect(await router.demo(FIXTURE, 'en', 'pins')).toEqual(PINS);
    expect(sdk.generate).toHaveBeenCalledWith({ task: 'pins', text: FIXTURE, lang: 'en' }, 'prefer_on_device', 'gemini-test');
  });

  it('keeps eligible demo data device-only when Remote Config disallows cloud', async () => {
    const sdk = transport({ fetchSettings: async () => ({ enabled: false, model: 'gemini-test' }) });
    const router = createRouter(sdk, () => ELIGIBLE, { en: [FIXTURE] });
    expect(await router.demo(FIXTURE, 'en', 'pins')).toEqual(PINS);
    expect(sdk.generate).toHaveBeenCalledWith(expect.anything(), 'only_on_device', 'gemini-test');
  });

  it('falls back to the guarded local route after a cloud 429 without an automatic retry', async () => {
    const sdk = transport();
    vi.mocked(sdk.generate).mockRejectedValueOnce({ customErrorData: { status: 429 } });
    const router = createRouter(sdk, () => ELIGIBLE, { en: [FIXTURE] });
    expect(await router.demo(FIXTURE, 'en', 'pins')).toBeNull();
    expect(router.status().quotaLimited).toBe(true);
    expect(router.status().cloudBlock).toBe('quota');
    expect(router.status().cloudAllowed).toBe(false);
    expect(sdk.generate).toHaveBeenCalledTimes(1);
    expect(await router.demo(FIXTURE, 'en', 'pins')).toEqual(PINS);
    expect(sdk.generate).toHaveBeenLastCalledWith(expect.anything(), 'only_on_device', 'gemini-test');
  });

  it('rejects text or contact details at the term entry point and checks the returned JSON', async () => {
    const sdk = transport();
    const router = createRouter(sdk, () => ELIGIBLE);
    for (const input of ['a full sentence', 'someone@mail.example', 'https://example.test', '123-5555', 'Jane']) {
      expect(await router.term(input, 'en')).toBeNull();
    }
    expect(sdk.generate).not.toHaveBeenCalled();
    vi.mocked(sdk.generate).mockResolvedValueOnce({ ...HINT, text: '{"hint1":"One","hint2":"Two"}' });
    expect(await router.term('idempotency', 'en')).toBeNull();
    vi.mocked(sdk.generate).mockResolvedValueOnce(HINT);
    expect(await router.term('idempotency', 'en')).toEqual(HINT);
    expect(sdk.generate).toHaveBeenLastCalledWith({ text: 'idempotency', lang: 'en', task: 'term' }, 'prefer_on_device', 'gemini-test');
  });

  it('sends the exact locally redacted preview once and only accepts cloud output', async () => {
    const sdk = transport();
    const router = createRouter(sdk, () => ELIGIBLE);
    const review = prepareCloudReview('Send the estimate to Dr. Jane Doe at jane@site.example, ０３-１２３４-５６７８ by 2026-12-03.');
    expect(review?.text).toBe('Send the estimate to [NAME] at [EMAIL], [PHONE] by 2026-12-03.');
    expect(Object.isFrozen(review)).toBe(true);
    expect(await router.ownCloud({ text: review!.text }, 'en')).toBeNull();
    expect(sdk.generate).not.toHaveBeenCalled();
    vi.mocked(sdk.generate).mockResolvedValueOnce(REWRITE);
    expect(await router.ownCloud(review!, 'en')).toEqual(REWRITE);
    expect(sdk.generate).toHaveBeenCalledWith(expect.objectContaining({ text: review!.text, task: 'rewrite' }), 'only_in_cloud', 'gemini-test');
    expect(await router.ownCloud(review!, 'en')).toBeNull();
    expect(sdk.generate).toHaveBeenCalledTimes(1);
  });
});
