// Check 4: Firebase AI Logic with App Check (reCAPTCHA Enterprise, no billing account),
// the free-tier cloud model, PREFER_ON_DEVICE fallback, and the ONLY_ON_DEVICE leak.
//
// Finding from the SDK source (firebase 13.4.0, @firebase/ai): when window.LanguageModel does
// not exist (mobile Chrome, Safari, Firefox), no on-device adapter is created and EVERY mode,
// including ONLY_ON_DEVICE, is sent to the cloud. The real app must check onDeviceReady() BEFORE
// calling a model that handles other people's words. Checking inferenceSource afterwards is too late.

import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type GenerativeModel } from 'firebase/ai';
import { LM_OPTIONS, nanoAvailability } from './nano';
import { setExtra, setResult } from './results';
import { errorText, logLine, setText } from './ui';

const DEMO_SENTENCE = 'Fictional demo line: Can Mika send the vendor estimate by next Thursday? Reply in one short line.';
const CLOUD_MODEL = (import.meta.env.VITE_CLOUD_MODEL as string | undefined) || 'gemini-3.5-flash-lite';

interface Ctx {
  app: FirebaseApp;
  appCheck: AppCheck | null;
  cloud: GenerativeModel;
  prefer: GenerativeModel;
  onlyDevice: GenerativeModel;
}

let ctx: Ctx | null = null;

function readConfig(): Record<string, string> | null {
  const raw = import.meta.env.VITE_FIREBASE_CONFIG as string | undefined;
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function setup(): Ctx | null {
  if (ctx) return ctx;
  const config = readConfig();
  if (!config) {
    setText('fb-config', 'Set VITE_FIREBASE_CONFIG in .env.local and restart npm run dev.');
    return null;
  }
  const app = initializeApp(config);

  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const debug = import.meta.env.VITE_APPCHECK_DEBUG === 'true' && isLocal; // never on the public URL
  if (debug) (self as any).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  const key = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_KEY as string | undefined;

  let appCheck: AppCheck | null = null;
  if (key || debug) {
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(key || 'debug-only'),
      isTokenAutoRefreshEnabled: true,
    });
  }

  const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
  const onDeviceParams = { createOptions: LM_OPTIONS as any };
  ctx = {
    app,
    appCheck,
    cloud: getGenerativeModel(ai, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: { model: CLOUD_MODEL } }),
    prefer: getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE, onDeviceParams, inCloudParams: { model: CLOUD_MODEL } }),
    onlyDevice: getGenerativeModel(ai, { mode: InferenceMode.ONLY_ON_DEVICE, onDeviceParams }),
  };
  setText(
    'fb-config',
    `project: ${config.projectId ?? '?'} ／ cloud model: ${CLOUD_MODEL} ／ App Check: ${
      debug ? 'debug token (localhost)' : key ? 'reCAPTCHA Enterprise' : 'none'
    }`,
  );
  return ctx;
}

export function initFirebaseLabel(): void {
  setup();
}

/** The guard the real app uses before touching other people's words. */
export async function onDeviceReady(): Promise<boolean> {
  return (await nanoAvailability()) === 'available';
}

export async function appCheckToken(): Promise<void> {
  const c = setup();
  if (!c) return;
  if (!c.appCheck) {
    logLine('fb-log', 'App Check has no site key or debug configuration');
    setResult('appcheck', 'fail', 'App Check is unconfigured');
    return;
  }
  try {
    const t = await getToken(c.appCheck, false);
    logLine('fb-log', `App Check token acquired (length ${t.token.length})`);
  } catch (err) {
    logLine('fb-log', `App Check token acquisition failed: ${errorText(err)}`);
    setResult('appcheck', 'fail', errorText(err));
  }
}

export async function cloudTen(): Promise<void> {
  const c = setup();
  if (!c) return;
  const calls: Array<Record<string, unknown>> = [];
  let ok = 0;
  let quota = 0;
  for (let i = 1; i <= 10; i++) {
    const t0 = performance.now();
    try {
      const r = await c.cloud.generateContent('Reply with the single word OK.');
      ok++;
      calls.push({ i, ok: true, ms: Math.round(performance.now() - t0), source: r.response.inferenceSource ?? null });
      logLine('fb-log', `cloud #${i} OK（${r.response.inferenceSource ?? '?'}）`);
    } catch (err) {
      const msg = errorText(err);
      if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) quota++;
      calls.push({ i, ok: false, ms: Math.round(performance.now() - t0), error: msg.slice(0, 200) });
      logLine('fb-log', `Cloud call #${i} failed: ${msg}`);
    }
  }
  setExtra('cloud', { model: CLOUD_MODEL, ok, quota, calls });
  setResult('free_model', ok === 10 ? 'pass' : 'fail', `${CLOUD_MODEL}: ${ok}/10 successful, ${quota} quota errors`);
  if (c.appCheck) {
    setResult(
      'appcheck',
      ok > 0 ? 'pass' : 'fail',
      ok > 0 ? 'A cloud call with App Check succeeded without billing' : 'All cloud calls failed',
    );
  }
}

export async function prepareDevice(): Promise<void> {
  const c = setup();
  if (!c) return;
  try {
    await c.prefer.initializeDeviceModel((p) => logLine('fb-log', `On-device model ${Math.round(p * 100)}%`, 300));
    logLine('fb-log', `initializeDeviceModel finished (availability: ${await nanoAvailability()})`);
  } catch (err) {
    logLine('fb-log', `initializeDeviceModel failed: ${errorText(err)}`);
  }
}

export async function preferCall(): Promise<void> {
  const c = setup();
  if (!c) return;
  const before = await nanoAvailability();
  try {
    const r = await c.prefer.generateContent(DEMO_SENTENCE);
    const source = r.response.inferenceSource ?? 'unknown';
    logLine('fb-log', `PREFER_ON_DEVICE → ${source}（availability: ${before}）`);
    setExtra('prefer', { availability: before, source });
    const expected = before === 'available' ? 'on_device' : 'in_cloud';
    setResult(
      'prefer_fallback',
      source === expected ? 'pass' : 'warn',
      `availability=${before} → ${source}${source === expected ? '' : ` (expected ${expected})`}`,
    );
  } catch (err) {
    logLine('fb-log', `PREFER_ON_DEVICE failed: ${errorText(err)}`);
    setResult('prefer_fallback', 'fail', `Error: ${errorText(err)}. The app must select the route.`);
  }
}

export async function leakCheck(): Promise<void> {
  const c = setup();
  if (!c) return;
  const ready = await onDeviceReady();
  try {
    const r = await c.onlyDevice.generateContent(DEMO_SENTENCE);
    const source = r.response.inferenceSource ?? 'unknown';
    logLine('fb-log', `ONLY_ON_DEVICE (unguarded)→ ${source}`);
    setExtra('onlyDevice', { guardReady: ready, source });
    if (source === 'in_cloud') {
      setResult('only_device_leak', 'warn', 'Cloud fallback observed. Check on-device model availability before calling ONLY_ON_DEVICE.');
    } else {
      setResult('only_device_leak', 'pass', `Processed on this device (${source})`);
    }
  } catch (err) {
    logLine('fb-log', `ONLY_ON_DEVICE stopped with an error: ${errorText(err)}`);
    setExtra('onlyDevice', { guardReady: ready, error: errorText(err) });
    setResult('only_device_leak', 'pass', 'The SDK stopped with an error. Keep the on-device guard in place.');
  }
}
