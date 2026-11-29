import type { LanguageModelCreateOptions, SingleRequestOptions } from 'firebase/ai';

export type AiLanguage = 'en' | 'ja';
export type TranslationLanguage = AiLanguage | 'es';

export interface Audience {
  adult: boolean;
  outsideRestrictedRegion: boolean;
}

export interface CloudGate extends Audience {
  online: boolean;
  remoteEnabled: boolean;
}

export function canUseCloud(gate: CloudGate): boolean {
  return gate.adult === true && gate.outsideRestrictedRegion === true && gate.online === true && gate.remoteEnabled === true;
}

interface LanguageModelAvailability {
  availability(options: LanguageModelCreateOptions): Promise<string>;
}

export function languageModelOptions(lang: AiLanguage, output: TranslationLanguage = lang): LanguageModelCreateOptions {
  return {
    expectedInputs: [{ type: 'text', languages: [lang] }],
    expectedOutputs: [{ type: 'text', languages: [output] }],
  };
}

export async function isDeviceModelAvailable(lang: AiLanguage, output: TranslationLanguage = lang): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const provider = (window as Window & { LanguageModel?: LanguageModelAvailability }).LanguageModel;
  if (!provider) return false;
  try {
    return (await provider.availability(languageModelOptions(lang, output))) === 'available';
  } catch {
    return false;
  }
}

export function deviceOnlyRequest(): SingleRequestOptions {
  // In the pinned SDK, only the cloud path uses this signal. Its already-aborted
  // state prevents even preparing request headers if the Chrome adapter is missing.
  return { signal: AbortSignal.abort() };
}
