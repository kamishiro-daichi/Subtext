// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isDeviceModelAvailable, languageModelOptions } from '../src/ai/guard';
import { instruction, responseSchemas } from '../src/ai/prompts';
import { createRouter, type AiTransport } from '../src/ai/routing';
import { chromeTranslation, protectTranslationFacts, translateLine, type Translate } from '../src/ai/translation';
import * as dictionary from '../src/dict';
import { translationControls } from '../src/ui/translation';
import { liveView } from '../src/ui/live';
import { MeetingSession } from '../src/meeting';
import { messages } from '../src/i18n';

const pair = { original: 'Please send the report.', from: 'en', to: 'ja' } as const;
const japanese = '報告書を送ってください。';
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function guardedTransport(source: 'on_device' | 'in_cloud') {
  const fetch = vi.fn(async () => { throw new Error('Unexpected network request'); });
  vi.stubGlobal('fetch', fetch);
  const generate = vi.fn<AiTransport['generate']>(async (_request, mode) => {
    if (mode !== 'only_on_device') await fetch();
    return { source, text: JSON.stringify({ text: japanese }) };
  });
  const fetchSettings = vi.fn(async () => ({ enabled: true, model: 'configured' }));
  const ai = createRouter({ configured: true, cloudConfigured: true, prepare: async () => true,
    online: () => true, available: isDeviceModelAvailable, generate, fetchSettings },
  () => ({ adult: true, outsideRestrictedRegion: true }));
  return { ai, fetch, generate, fetchSettings };
}

describe('In my language never puts a real line on a cloud-capable route', () => {
  it.each([undefined, 'downloadable', 'downloading', 'unavailable'])('does not dispatch when Nano is %s', async (state) => {
    if (state) vi.stubGlobal('LanguageModel', { availability: async () => state });
    const { ai, fetch, generate, fetchSettings } = guardedTransport('on_device');
    expect(await translateLine(pair, ai.translateDevice)).toBeNull();
    expect(generate).not.toHaveBeenCalled();
    expect(fetchSettings).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps the meeting and rewind controls local even with the practice cloud gate open', async () => {
    const { ai, fetch, generate, fetchSettings } = guardedTransport('in_cloud');
    await ai.refresh();
    expect(ai.status().cloudAllowed).toBe(true);
    fetchSettings.mockClear();
    const session = new MeetingSession('en');
    const view = liveView({ copy: messages.en, lang: 'en', title: messages.en.liveMeeting, session,
      translation: translationControls('en', 'en', 'ja', {}, ai.translateDevice, vi.fn()),
      onStop() {}, onSource() {} });
    document.body.append(view.main);
    try {
      session.ingest('Please send the meeting notes by tomorrow.');
      view.update();
      async function openTranslation(selector: string) {
        view.main.querySelector<HTMLButtonElement>(selector + ' .translation-toggle')!.click();
        await vi.waitFor(() => expect(view.main.querySelector(selector + ' .translation-output')?.textContent)
          .toBe('Translation is unavailable on this device.'));
      }
      const disclosure = view.main.querySelector<HTMLDetailsElement>('.row-disclosure')!;
      disclosure.open = true;
      await openTranslation('.row-original-panel');
      const rewind = [...view.main.querySelectorAll('button')].find((button) => button.textContent === messages.en.rewind)!;
      rewind.click();
      await openTranslation('.explanation');
      expect(generate).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
      expect(fetchSettings).not.toHaveBeenCalled();
    } finally { view.dispose(); }
  });

  it('checks the actual language pair, then uses only the private Firebase adapter', async () => {
    const availability = vi.fn(async () => 'available');
    vi.stubGlobal('LanguageModel', { availability });
    const { ai, generate, fetch, fetchSettings } = guardedTransport('on_device');
    const chrome = vi.fn<Translate>();
    const result = await translateLine(pair, ai.translateDevice, chrome);
    expect(result).toEqual({ text: japanese, source: 'nano' });
    expect(chrome).not.toHaveBeenCalled();
    expect(availability).toHaveBeenCalledWith(languageModelOptions('en', 'ja'));
    const [request, mode] = generate.mock.calls[0];
    expect(request).toMatchObject({ task: 'translate', targetLanguage: 'ja', text: pair.original });
    expect(mode).toBe('only_on_device');
    expect(instruction(request)).toContain('Answer in Japanese');
    expect(responseSchemas.translate.required).toEqual(['text']);
    expect(fetch).not.toHaveBeenCalled();
    expect(fetchSettings).not.toHaveBeenCalled();
  });

  it('discards an in_cloud response from the private route', async () => {
    vi.stubGlobal('LanguageModel', { availability: async () => 'available' });
    const { ai } = guardedTransport('in_cloud');
    const fallback = vi.fn<Translate>(async () => '報告書を送付してください。');
    expect(await translateLine(pair, ai.translateDevice, fallback)).toEqual({
      text: '報告書を送付してください。', source: 'translator',
    });
    expect(fallback).toHaveBeenCalledOnce();
  });
});

describe('translation facts and fallback order', () => {
  it('uses the bundled translated meaning before either model', async () => {
    const phrase = dictionary.lookupTerm('a bit pricey for me', 'en')!;
    expect(phrase.ja?.length).toBeGreaterThan(0);
    const model = vi.fn<Translate>();
    expect(await translateLine({ ...pair, original: phrase.term }, model, model))
      .toEqual({ source: 'dictionary', text: phrase.ja });
    expect(model).not.toHaveBeenCalled();
  });

  it('translates the whole line, not one phrase of it, when the interpreter asks for exactly these words', async () => {
    const model = vi.fn<Translate>(async () => '⟦0⟧までにレポートを送ります。');
    // "soon" is a dictionary phrase, but it must not stand in for a line that says more.
    const result = await translateLine({ from: 'en', to: 'ja', original: 'I will send it soon, by 3 pm', wholeLine: true }, model, model);
    expect(model.mock.calls[0]?.[0]).toBe('I will send it soon, by ⟦0⟧');
    expect(result).toEqual({ source: 'nano', text: '15:00までにレポートを送ります。' });
    const own = vi.fn<Translate>(async () => 'I will send it as soon as possible.');
    // The user's own Japanese is translated as typed, not replaced by a dictionary gloss.
    expect(await translateLine({ from: 'ja', to: 'en', original: '早めに送ります。', wholeLine: true }, own, own))
      .toEqual({ source: 'nano', text: 'I will send it as soon as possible.' });
    expect(own.mock.calls[0]?.[0]).toBe('早めに送ります。');
  });

  it('translates the phrase meaning when the dictionary lacks the requested language', async () => {
    const phrase = dictionary.lookupTerm('play it by ear', 'en')!;
    const nano = vi.fn<Translate>(async () => 'Decidiremos sobre la marcha.');
    const result = await translateLine({ from: 'en', to: 'es', original: 'Let us play it by ear.' }, nano);
    expect(nano.mock.calls[0][0]).toBe(phrase.gloss);
    expect(result?.text).toBe('Decidiremos sobre la marcha.');
  });

  it('rejects an omitted name, dropped figure, missing date, duplicated token or invented figure', () => {
    const facts = protectTranslationFacts('Nia will bring 25 flowers on Friday.', 'en', { registeredNames: ['Nia'] }, 'ja')!;
    expect(facts.input).toBe('⟦0⟧ will bring ⟦1⟧ flowers on ⟦2⟧.');
    expect(facts.restore('⟦2⟧に⟦0⟧が花を⟦1⟧本持ってきます。')).toBe('金曜日にNiaが花を25本持ってきます。');
    for (const result of ['⟦1⟧ ⟦2⟧', '⟦0⟧ ⟦2⟧', '⟦0⟧ ⟦1⟧', '⟦0⟧ ⟦1⟧ ⟦2⟧ ⟦0⟧', '⟦0⟧ ⟦1⟧ ⟦2⟧ 99', '⟦0⟧ ⟦1⟧ ⟦2⟧ 二件']) {
      expect(facts.restore(result)).toBeNull();
    }
  });

  it('says a day and its time together in the other language', () => {
    const facts = protectTranslationFacts('Could you send me the draft by Friday at 3 pm', 'en', {}, 'ja')!;
    expect(facts.input).toBe('Could you send me the draft by ⟦0⟧');
    expect(facts.restore('⟦0⟧までに下書きを送っていただけますか？')).toBe('金曜日の15:00までに下書きを送っていただけますか？');
  });

  it('tries the local Translator after an unsafe Nano result and reports its source', async () => {
    const nano = vi.fn<Translate>(async () => 'Llegará pronto.');
    const chrome = vi.fn<Translate>(async () => '⟦0⟧ llegará a las ⟦1⟧.');
    const result = await translateLine({ ...pair, original: 'Nia will arrive at 10:45.', to: 'es' }, nano, chrome);
    expect(nano.mock.calls[0]).toEqual(['⟦0⟧ will arrive at ⟦1⟧.', 'en', 'es']);
    expect(result).toEqual({ text: 'Nia llegará a las 10:45.', source: 'translator' });
  });

  it('uses the local plain restatement for a same-language request', async () => {
    const model = vi.fn<Translate>();
    const input = { ...pair, to: 'en' as const, plain: 'Send the report.' };
    expect(await translateLine(input, model, model)).toEqual({ source: 'original', text: input.plain });
    expect(model).not.toHaveBeenCalled();
  });

  it('checks a local Translator pair before creating it and releases the session', async () => {
    const destroy = vi.fn();
    const create = vi.fn(async () => ({ translate: async () => japanese, destroy }));
    const availability = vi.fn(async () => 'available');
    vi.stubGlobal('Translator', { availability, create });
    expect(await chromeTranslation(pair.original, 'en', 'ja')).toBe(japanese);
    expect(availability).toHaveBeenCalledWith({ sourceLanguage: 'en', targetLanguage: 'ja' });
    expect(create).toHaveBeenCalledAfter(availability);
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('does not install packs or use the desktop Translator on a phone', async () => {
    const create = vi.fn();
    const availability = vi.fn(async () => 'downloadable');
    vi.stubGlobal('Translator', { availability, create });
    expect(await chromeTranslation(pair.original, 'en', 'es')).toBeNull();
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android');
    availability.mockResolvedValue('available');
    expect(await chromeTranslation(pair.original, 'en', 'es')).toBeNull();
    expect(create).not.toHaveBeenCalled();
    expect(availability).toHaveBeenCalledOnce();
  });

  it('shows the local machine tag only on demand, retains the original and does not call again when reopened', async () => {
    const nano = vi.fn<Translate>(async () => japanese);
    const source = vi.fn();
    const controls = translationControls('en', 'en', 'ja', {}, nano, source);
    document.body.append(pair.original, controls(pair.original));
    expect(nano).not.toHaveBeenCalled();
    const button = document.querySelector('button')!;
    expect(button.textContent).toBe('In Japanese');
    button.click();
    await vi.waitFor(() => expect(document.querySelector('.row-translation-text')?.textContent).toBe(japanese));
    expect(document.body.textContent).toContain(pair.original);
    expect(document.querySelector('.ai-detail')?.textContent).toBe('On-device AI');
    expect(source).toHaveBeenCalledOnce();
    button.click();
    button.click();
    expect(nano).toHaveBeenCalledOnce();
  });
});
