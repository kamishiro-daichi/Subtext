import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type AI } from 'firebase/ai';
import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { fetchAndActivate, getRemoteConfig, getValue } from 'firebase/remote-config';
import { deviceOnlyRequest, isDeviceModelAvailable, languageModelOptions } from './guard';
import { instruction, responseSchemas } from './prompts';
import type { AiTransport } from './routing';

const DEFAULT_CLOUD_MODEL = 'gemini-3.5-flash-lite';

let cloudAi: AI | null = null;

export function createRuntime(config: FirebaseOptions, siteKey?: string): AiTransport {
  const cloudConfigured = Boolean(siteKey);

  function cloudApp() {
    if (!config || !cloudConfigured) throw new Error('Cloud settings are missing');
    return initializeApp(config, { name: 'subtext-cloud', automaticDataCollectionEnabled: false });
  }

  function getCloudAi() {
    if (cloudAi) return cloudAi;
    const app = cloudApp();
    if (!siteKey) throw new Error('App Check settings are missing');
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: false,
    });
    cloudAi = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
    return cloudAi;
  }

  function getDeviceAi() {
    if (!config) throw new Error('AI settings are missing');
    // A separate app prevents App Check or Remote Config initialization when
    // the only requested operation is guarded on-device inference.
    const app = initializeApp(config, { name: 'subtext-device', automaticDataCollectionEnabled: false });
    return getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
  }

  return {
    configured: Boolean(config),
    cloudConfigured,
    online: () => globalThis.navigator?.onLine === true,
    available: isDeviceModelAvailable,
    async prepare(lang) {
      const model = getGenerativeModel(getDeviceAi(), {
        mode: InferenceMode.ONLY_ON_DEVICE,
        onDeviceParams: { createOptions: languageModelOptions(lang) },
      });
      await model.initializeDeviceModel();
      return isDeviceModelAvailable(lang);
    },
    async fetchSettings() {
      const remote = getRemoteConfig(cloudApp());
      remote.settings.minimumFetchIntervalMillis = 0;
      remote.settings.fetchTimeoutMillis = 3_500;
      remote.defaultConfig = { cloud_enabled: false, cloud_model: DEFAULT_CLOUD_MODEL };
      await fetchAndActivate(remote);
      const enabled = getValue(remote, 'cloud_enabled');
      const model = getValue(remote, 'cloud_model').asString().trim() || DEFAULT_CLOUD_MODEL;
      return {
        enabled: enabled.getSource() === 'remote' && enabled.asString() === 'true' && /^gemini-[a-z0-9._-]{2,64}$/i.test(model),
        model,
      };
    },
    async generate(request, mode, cloudModel, signal) {
      if (signal?.aborted) return null;
      const privateRoute = mode === InferenceMode.ONLY_ON_DEVICE;
      const system = instruction(request);
      const schema = responseSchemas[request.task];
      const model = getGenerativeModel(privateRoute ? getDeviceAi() : getCloudAi(), {
        mode,
        onDeviceParams: {
          createOptions: { ...languageModelOptions(request.lang, request.targetLanguage), initialPrompts: [{ role: 'system', content: [{ type: 'text', value: system }] }] },
          promptOptions: { responseConstraint: schema },
        },
        inCloudParams: privateRoute ? undefined : {
          model: cloudModel ?? DEFAULT_CLOUD_MODEL,
          systemInstruction: system,
          generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: 1_024 },
        },
      });
      // A recording never takes the device route: it exists only for browsers that cannot listen themselves.
      if (request.audio && privateRoute) return null;
      const content = request.audio
        ? [{ type: 'inlineData' as const, inlineData: { mimeType: request.audio.mimeType, data: request.audio.data } }, { type: 'text' as const, text: request.text }]
        : request.text;
      const { response } = await model.generateContent(content, privateRoute ? deviceOnlyRequest() : { timeout: request.audio ? 15_000 : 6_000, signal });
      const source = response.inferenceSource;
      if (source !== 'on_device' && source !== 'in_cloud') return null;
      return { text: response.text(), source };
    },
  };
}
