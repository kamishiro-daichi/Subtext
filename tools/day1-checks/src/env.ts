// A snapshot of the device and browser. Nothing here identifies the person.

export function speechCtor(): any {
  const w = window as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function collectEnv(): Record<string, unknown> {
  const nav = navigator as any;
  const sr = speechCtor();
  return {
    origin: location.origin,
    userAgent: navigator.userAgent,
    brands: nav.userAgentData?.brands ?? null,
    mobile: nav.userAgentData?.mobile ?? null,
    platform: nav.userAgentData?.platform ?? null,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    languages: navigator.languages,
    secureContext: window.isSecureContext,
    online: navigator.onLine,
    deviceMemoryGB: nav.deviceMemory ?? null,
    cpuCores: navigator.hardwareConcurrency ?? null,
    hasLanguageModel: 'LanguageModel' in window,
    hasSpeechRecognition: Boolean(sr),
    speechApi: {
      available: typeof sr?.available === 'function',
      install: typeof sr?.install === 'function',
      legacyAvailableOnDevice: typeof sr?.availableOnDevice === 'function',
    },
    hasTranslator: 'Translator' in window,
    hasSegmenter: typeof (Intl as any).Segmenter === 'function',
  };
}
