import { expect, it, vi } from 'vitest';
import { acceptsResponse, instruction, parseInterpretation } from './prompts';
import { createRouter, type AiTransport } from './routing';

const good = JSON.stringify({ translation: '金曜は空いていますか？', replies: [{ kind: 'answer', say: 'Yes, I am free.', means: 'はい。' }] });

it('accepts only the interpretation shape', () => {
  expect(parseInterpretation(good)?.replies).toHaveLength(1);
  expect(acceptsResponse('interpret', JSON.stringify({ translation: 'x', replies: [] }))).toBe(true);
  expect(acceptsResponse('interpret', JSON.stringify({ translation: 'x' }))).toBe(false);
  expect(acceptsResponse('interpret', JSON.stringify({ translation: 'x', replies: [{ kind: 'praise', say: 'a', means: 'b' }] }))).toBe(false);
  expect(acceptsResponse('interpret', JSON.stringify({ translation: 'x', replies: [], extra: 1 }))).toBe(false);
  const system = instruction({ text: 'x', lang: 'en', targetLanguage: 'ja', task: 'interpret' });
  expect(system).toContain('Japanese translation');
  expect(system).toContain('Do not describe or judge the speaker');
});

function transport(device: boolean, generate: AiTransport['generate']): AiTransport {
  return {
    configured: true, cloudConfigured: true, online: () => true, available: async () => device,
    prepare: async () => device, fetchSettings: async () => ({ enabled: true, model: 'gemini-test' }), generate,
  };
}
const adult = () => ({ adult: true, outsideRestrictedRegion: true });

it('interprets on the device when the model is there, whatever was agreed', async () => {
  const generate = vi.fn<AiTransport['generate']>(async () => ({ text: good, source: 'on_device' }));
  const result = await createRouter(transport(true, generate), adult).interpret('Are you free on Friday?', 'en', 'ja', true);
  expect(generate.mock.calls[0]?.[1]).toBe('only_on_device');
  expect(result).toMatchObject({ translation: '金曜は空いていますか？', source: 'on_device' });
});

it('never sends a line to the cloud without agreement for this conversation', async () => {
  const generate = vi.fn<AiTransport['generate']>(async () => ({ text: good, source: 'in_cloud' }));
  const router = createRouter(transport(false, generate), adult);
  expect(await router.interpret('Are you free on Friday?', 'en', 'ja', false)).toBeNull();
  expect(generate).not.toHaveBeenCalled();
  expect(await router.interpret('Are you free on Friday?', 'en', 'ja', true)).toMatchObject({ source: 'in_cloud' });
  expect(generate.mock.calls[0]?.[1]).toBe('only_in_cloud');
});

it('keeps the cloud gate: no cloud for a user who has not confirmed eligibility', async () => {
  const generate = vi.fn<AiTransport['generate']>(async () => ({ text: good, source: 'in_cloud' }));
  const router = createRouter(transport(false, generate), () => ({ adult: false, outsideRestrictedRegion: true }));
  expect(await router.interpret('Are you free on Friday?', 'en', 'ja', true)).toBeNull();
  expect(generate).not.toHaveBeenCalled();
});

it('sends a recording only to the cloud and only with agreement', async () => {
  const heard = JSON.stringify({ said: 'Are you free?', translation: '空いていますか？', replies: [] });
  const generate = vi.fn<AiTransport['generate']>(async () => ({ text: heard, source: 'in_cloud' }));
  const router = createRouter(transport(true, generate), adult);
  const clip = { mimeType: 'audio/wav' as const, data: 'AAAA' };
  expect(await router.interpretAudio(clip, 'en', 'ja', false)).toBeNull();
  expect(generate).not.toHaveBeenCalled();
  expect(await router.interpretAudio(clip, 'en', 'ja', true)).toMatchObject({ said: 'Are you free?', source: 'in_cloud' });
  expect(generate.mock.calls[0]?.[1]).toBe('only_in_cloud');
  expect(generate.mock.calls[0]?.[0].audio).toEqual(clip);
});
