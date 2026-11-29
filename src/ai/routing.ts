import { practiceSource } from '../practice/script';
import { canUseCloud, type AiLanguage, type Audience, type TranslationLanguage } from './guard';
import type { RuleContext } from '../rules';
import { acceptsResponse, instruction, parseHeard, parseInterpretation, type AudioClip, type Interpretation, type MeetingTask, type ModelRequest, type Preferences, type RecapContent } from './prompts';
import { fictionalRecapSummaries, readTwinSummary, recapGlossesFor, recapInput, verifyRecap, type RecapPersona, type TwinSummary } from './recap';
import { isModelInput, takeCloudReview, type CloudReview } from './redaction';

export type InferenceSource = 'on_device' | 'in_cloud';
export type CloudBlock = 'offline' | 'quota' | 'confirmation' | 'disabled';
export type RoutingMode = 'only_on_device' | 'prefer_on_device' | 'only_in_cloud';
export interface AiResult { text: string; source: InferenceSource }
export interface RecapResult extends RecapContent { source: InferenceSource }
export interface PracticeRecapResult extends RecapResult {
  sentText?: string;
  sentInstruction?: string;
}
export interface PracticeRecaps {
  recap(lineIds: readonly string[], context?: RuleContext, signal?: AbortSignal): Promise<PracticeRecapResult | null>;
  close(): void;
}

export interface CloudSettings { enabled: boolean; model: string }

export interface AiTransport {
  configured: boolean;
  cloudConfigured: boolean;
  online(): boolean;
  available(lang: AiLanguage, output?: TranslationLanguage): Promise<boolean>;
  warmSetup?(): Promise<void>;
  prepare(lang: AiLanguage): Promise<boolean>;
  fetchSettings(): Promise<CloudSettings>;
  generate(request: ModelRequest, mode: RoutingMode, cloudModel?: string, signal?: AbortSignal): Promise<AiResult | null>;
}

export type DemoLines = Partial<Record<AiLanguage, readonly string[]>>;
const SETTINGS_TTL_MS = 60_000;
const QUOTA_COOLDOWN_MS = 60_000;

function isQuotaError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const details = error as { status?: number; customErrorData?: { status?: number }; message?: string };
  return (details.status ?? details.customErrorData?.status) === 429 ||
    (typeof details.message === 'string' && /\b429\b|RESOURCE_EXHAUSTED/.test(details.message));
}

function isSingleTerm(term: string, lang: AiLanguage): boolean {
  if (term.length < 2 || term.length > 48) return false;
  const english = /^(?:[a-z]+(?:-[a-z]+)*|[A-Z]{2,12})$/;
  if (english.test(term)) return true;
  return lang === 'ja' && /^[\p{Script=Katakana}\p{Script=Han}ー]{2,24}$/u.test(term);
}

export function createRouter(transport: AiTransport, getAudience: () => Audience, demoLines: DemoLines = {}) {
  const allowedDemo = { en: new Set(demoLines.en), ja: new Set(demoLines.ja) };
  let settings: CloudSettings | null = null;
  let expiresAt = 0;
  let retryAfter = 0;
  let pending: Promise<void> | null = null;

  function allowedByGate(remoteEnabled: boolean): boolean {
    return canUseCloud({ ...getAudience(), online: transport.online(), remoteEnabled });
  }

  function status() {
    const audience = getAudience();
    const online = transport.online();
    const quotaLimited = Date.now() < retryAfter;
    const remoteEnabled = settings?.enabled === true && Date.now() < expiresAt;
    const cloudAllowed = transport.cloudConfigured && !quotaLimited &&
      canUseCloud({ ...audience, online, remoteEnabled });
    const cloudBlock: CloudBlock | null = cloudAllowed ? null : !online ? 'offline' : quotaLimited ? 'quota'
      : transport.cloudConfigured && (audience.adult !== true || audience.outsideRestrictedRegion !== true)
        ? 'confirmation' : 'disabled';
    return { configured: transport.configured, cloudConfigured: transport.cloudConfigured, cloudAllowed, quotaLimited, online, cloudBlock };
  }

  function refresh(): Promise<void> {
    // This fetch uses project settings only. No user inputs are passed to it.
    if (!transport.cloudConfigured || !allowedByGate(true) || Date.now() < retryAfter) {
      return Promise.resolve();
    }
    if (Date.now() < expiresAt) return Promise.resolve();
    pending ??= transport.fetchSettings().then((remote) => {
      settings = remote;
      expiresAt = Date.now() + SETTINGS_TTL_MS;
    }).catch(() => {
      settings = null;
      expiresAt = 0;
    }).finally(() => {
      pending = null;
    });
    return pending;
  }

  async function run(request: ModelRequest, mode: RoutingMode, signal?: AbortSignal): Promise<AiResult | null> {
    if (signal?.aborted || !transport.configured || !isModelInput(request.text)) return null;
    try {
      if (mode === 'only_on_device') {
        const available = request.task === 'translate'
          ? await transport.available(request.lang, request.targetLanguage) : await transport.available(request.lang);
        if (!available) return null;
      } else if (!status().cloudAllowed) {
        return null;
      }
      if (signal?.aborted) return null;
      const result = signal
        ? await transport.generate(request, mode, settings?.model, signal)
        : await transport.generate(request, mode, settings?.model);
      if (signal?.aborted || !result || (mode === 'only_on_device' && result.source !== 'on_device') ||
          (mode === 'only_in_cloud' && result.source !== 'in_cloud')) return null;
      return acceptsResponse(request.task, result.text) ? result : null;
    } catch (error) {
      if (mode !== 'only_on_device' && isQuotaError(error)) retryAfter = Date.now() + QUOTA_COOLDOWN_MS;
      return null;
    }
  }

  async function preferDevice(request: ModelRequest, signal?: AbortSignal): Promise<AiResult | null> {
    if (signal?.aborted) return null;
    await refresh();
    return run(request, status().cloudAllowed ? 'prefer_on_device' : 'only_on_device', signal);
  }

  async function rewriteRecap(
    originals: readonly string[], lang: AiLanguage, summary: string | undefined,
    generate: (request: ModelRequest) => Promise<AiResult | null>, context?: RuleContext,
  ): Promise<RecapResult | null> {
    if (originals.length === 0 || originals.length > 40 || originals.some((line) => !line.trim())) return null;
    const text = recapInput(originals, summary);
    const fixed = { ...context, now: context?.now ?? new Date() };
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await generate({ text, lang, task: 'recap' });
      if (!result) return null;
      const verified = verifyRecap(result.text, originals, lang, fixed);
      if (verified) return { ...verified, source: result.source };
    }
    return null;
  }

  async function deviceAvailable(lang: AiLanguage): Promise<boolean> {
    if (!transport.configured) return false;
    try { return await transport.available(lang); } catch { return false; }
  }

  function createPracticeRecaps(getCurrentSummary: () => TwinSummary | null, cloudAgreed: boolean): PracticeRecaps {
    const practice = new AbortController();
    const cloudGroups = new WeakMap<AbortSignal, Map<string, Promise<RecapResult | null>>>();
    function currentSummary(): string | null {
      const current = getCurrentSummary();
      return current ? readTwinSummary(current, 'en') : null;
    }

    return {
      close: () => practice.abort(),
      async recap(lineIds, context, signal) {
        const requestSignal = signal ? AbortSignal.any([practice.signal, signal]) : practice.signal;
        if (requestSignal.aborted || lineIds.length === 0 || lineIds.length > 40) return null;
        // Use original bundled wording, including the listener placeholder. Live display text and
        // spoken answers never enter this route. The interface can substitute a name locally.
        const selected = [...new Set(lineIds)];
        if (selected.length !== lineIds.length) return null;
        const group = practiceSource(selected[0])?.cloudGroup;
        if (!group) return null;
        const indices = selected.map((id) => group.findIndex((line) => line.id === id));
        if (indices.includes(-1)) return null;
        const originals = indices.map((index) => group[index].text);
        let local = await deviceAvailable('en');
        if (requestSignal.aborted || (!local && cloudAgreed !== true)) return null;
        if (!local) {
          await refresh();
          local = await deviceAvailable('en');
        }
        if (requestSignal.aborted) return null;

        if (local) {
          const summary = currentSummary();
          if (summary === null) return null;
          return rewriteRecap(originals, 'en', summary, (request) => {
            if (currentSummary() !== summary) return Promise.resolve(null);
            return run(request, 'only_on_device', requestSignal);
          }, context);
        }

        // The cloud prompt always contains a fixed fictional group. The subset selected by the
        // device, the listener summary and any substitution for the name placeholder stay local.
        const fictional = group.map(({ text }) => text);
        if (!status().cloudAllowed) return null;
        const id = group[0].id;
        const lifetime = signal ?? practice.signal;
        const cached = cloudGroups.get(lifetime) ?? new Map<string, Promise<RecapResult | null>>();
        cloudGroups.set(lifetime, cached);
        let pending = cached.get(id);
        if (!pending) {
          pending = rewriteRecap(fictional, 'en', undefined, async (request) => {
            if (requestSignal.aborted || await deviceAvailable('en')) return null;
            return run(request, 'only_in_cloud', requestSignal);
          }, { now: context?.now });
          cached.set(id, pending);
          void pending.then((result) => {
            if (!result) cached.delete(id);
          }, () => cached.delete(id));
        }
        const result = await pending;
        if (!result || requestSignal.aborted) return null;
        const lines = result.lines.flatMap(({ source, text }) => {
          const index = indices.indexOf(source);
          return index < 0 ? [] : [{ source: index, text }];
        }).sort((a, b) => a.source - b.source);
        if (!lines.length) return null;
        const sentText = recapInput(fictional);
        return {
          ...result, lines, glosses: recapGlossesFor(result.glosses, originals, 'en'), sentText,
          sentInstruction: instruction({ text: sentText, lang: 'en', task: 'recap' }),
        };
      },
    };
  }

  return {
    status,
    refresh,
    deviceAvailable,
    createPracticeRecaps,
    async warmSetup(): Promise<boolean> {
      if (!transport.configured) return false;
      try { await transport.warmSetup?.(); return true; } catch { return false; }
    },
    async prepare(lang: AiLanguage): Promise<boolean> {
      if (!transport.configured) return false;
      try { return await transport.prepare(lang); } catch { return false; }
    },
    /**
     * The interpreter (AGENTS rule 20): what someone just said, translated, with replies the listener could say.
     * Runs on the device when Gemini Nano is available. It goes to the cloud only when the device has no model
     * and the user agreed for this conversation (`cloudAgreed`), after the usual cloud gate.
     */
    async interpret(text: string, lang: AiLanguage, targetLanguage: TranslationLanguage, cloudAgreed: boolean,
      signal?: AbortSignal, earlier: readonly string[] = []): Promise<(Interpretation & { source: InferenceSource }) | null> {
      // The last two lines before this one say what a short "And you?" or "Why?" refers to. Context only.
      const context = earlier.slice(-2).map((line) => line.replace(/\s+/gu, ' ').trim()).filter(Boolean).join(' / ').slice(-300);
      const request: ModelRequest = { text: context ? `Earlier: ${context}\nNow: ${text}` : text, lang, targetLanguage, task: 'interpret' };
      let result: AiResult | null = null;
      if (transport.configured && await transport.available(lang, targetLanguage).catch(() => false)) {
        result = await run(request, 'only_on_device', signal);
      } else if (cloudAgreed === true) {
        await refresh();
        result = await run(request, 'only_in_cloud', signal);
      }
      const parsed = result && parseInterpretation(result.text);
      return parsed && result ? { ...parsed, source: result.source } : null;
    },
    /**
     * The interpreter's audio route (AGENTS rule 20), for browsers with no speech recognition at all: a short
     * recording goes to Gemini, which returns what was said, its translation and replies. Cloud only, and only
     * with the user's agreement for this conversation.
     */
    async interpretAudio(audio: AudioClip, lang: AiLanguage, targetLanguage: TranslationLanguage, cloudAgreed: boolean,
      signal?: AbortSignal): Promise<(Interpretation & { said: string; source: InferenceSource }) | null> {
      if (cloudAgreed !== true || audio.mimeType !== 'audio/wav' || !audio.data || audio.data.length > 2_000_000) return null;
      await refresh();
      const result = await run({ text: 'Interpret the recording.', lang, targetLanguage, task: 'hear', audio }, 'only_in_cloud', signal);
      const parsed = result && parseHeard(result.text);
      return parsed && result ? { ...parsed, source: result.source } : null;
    },
    meeting(text: string, lang: AiLanguage, task: MeetingTask): Promise<AiResult | null> {
      return run({ text, lang, task }, 'only_on_device');
    },
    async translateDevice(text: string, lang: AiLanguage, targetLanguage: TranslationLanguage): Promise<string | null> {
      const result = await run({ text, lang, targetLanguage, task: 'translate' }, 'only_on_device');
      return result ? (JSON.parse(result.text) as { text: string }).text : null;
    },
    demo(text: string, lang: AiLanguage, task: MeetingTask): Promise<AiResult | null> {
      if (!allowedDemo[lang].has(text)) return Promise.resolve(null);
      return preferDevice({ text, lang, task });
    },
    recap(lines: readonly string[], lang: AiLanguage, summary: TwinSummary, context?: RuleContext, signal?: AbortSignal): Promise<RecapResult | null> {
      const text = readTwinSummary(summary, lang);
      if (text === null) return Promise.resolve(null);
      return rewriteRecap([...lines], lang, text, (request) => run(request, 'only_on_device', signal), context);
    },
    demoRecap(lines: readonly string[], lang: AiLanguage, persona: RecapPersona, context?: RuleContext, signal?: AbortSignal): Promise<RecapResult | null> {
      const originals = [...lines];
      if (!Object.hasOwn(fictionalRecapSummaries, persona) || originals.some((line) => !allowedDemo[lang].has(line))) {
        return Promise.resolve(null);
      }
      return rewriteRecap(originals, lang, fictionalRecapSummaries[persona], (request) => preferDevice(request, signal), context);
    },
    term(term: string, lang: AiLanguage): Promise<AiResult | null> {
      if (!isSingleTerm(term, lang)) return Promise.resolve(null);
      return preferDevice({ text: term, lang, task: 'term' });
    },
    ownDevice(text: string, lang: AiLanguage, preferences?: Preferences): Promise<AiResult | null> {
      return run({ text, lang, preferences, task: 'rewrite' }, 'only_on_device');
    },
    async ownCloud(review: CloudReview, lang: AiLanguage, preferences?: Preferences): Promise<AiResult | null> {
      const text = takeCloudReview(review);
      if (text === null) return null;
      await refresh();
      return run({ text, lang, preferences, task: 'rewrite' }, 'only_in_cloud');
    },
  };
}
