import type { FirebaseOptions } from 'firebase/app';
import { isDeviceModelAvailable } from './guard';
import type { AiTransport } from './routing';

function readConfig(raw: string | undefined): FirebaseOptions | null {
  try {
    const config = JSON.parse(raw ?? '{}') as FirebaseOptions | null;
    if (config && ['apiKey', 'appId', 'projectId'].every((key) => {
      const value = config[key as keyof FirebaseOptions];
      return typeof value === 'string' && value.trim() && value !== '...';
    })) return config;
  } catch {
    // Invalid local configuration leaves AI unavailable.
  }
  return null;
}

export function createFirebaseTransport(): AiTransport {
  const config = readConfig(import.meta.env.VITE_FIREBASE_CONFIG);
  const siteKey = (import.meta.env.VITE_RECAPTCHA_ENTERPRISE_KEY as string | undefined)?.trim();
  let ready: AiTransport | undefined;
  let loading: Promise<AiTransport> | undefined;

  function load() {
    if (!config) throw new Error('AI settings are missing');
    loading ??= import('./firebase-sdk').then(({createRuntime}) => {
      ready = createRuntime(config, siteKey);
      return ready;
    }).catch((error: unknown) => { loading = undefined; throw error; });
    return loading;
  }

  return {
    configured: Boolean(config), cloudConfigured: Boolean(config && siteKey),
    online: () => globalThis.navigator?.onLine === true,
    async available(...pair) {
      if (!config || !await isDeviceModelAvailable(...pair)) return false;
      if (ready) return true;
      await load();
      return isDeviceModelAvailable(...pair);
    },
    warmSetup: async () => { await load(); },
    prepare: (lang) => ready ? ready.prepare(lang) : load().then((sdk) => sdk.prepare(lang)),
    fetchSettings: () => load().then((sdk) => sdk.fetchSettings()),
    // The device check or the gated Remote Config lookup loaded the SDK before
    // the router's final check. Do not add another async boundary before dispatch.
    generate: (...args) => ready ? ready.generate(...args) : Promise.resolve(null),
  };
}
