import type { Language } from './i18n';

let japaneseSelected = false;
let registration: ServiceWorkerRegistration | undefined;
let lastRequest: { worker: ServiceWorker; finished: boolean } | undefined;

export function setOfflineFontLanguages(uiLanguage: Language, conversationLanguage: Language): void {
  japaneseSelected = uiLanguage === 'ja' || conversationLanguage === 'ja';
  precacheJapaneseFonts();
}

function precacheJapaneseFonts(retry = false): void {
  const worker = registration?.active;
  if (!japaneseSelected || !worker || !navigator.onLine) return;
  if (lastRequest?.worker === worker && (lastRequest.finished || !retry)) return;

  const channel = new MessageChannel();
  const request = { worker, finished: false };
  lastRequest = request;
  const timer = window.setTimeout(() => finish(false), 30_000);
  function finish(cached: boolean): void {
    window.clearTimeout(timer);
    channel.port1.close();
    if (lastRequest !== request) return;
    if (cached) request.finished = true;
    else lastRequest = undefined;
  }

  channel.port1.onmessage = ({ data }) => finish(data === true);
  try {
    // Do not send language preferences, user data or fetchable URLs to the worker.
    worker.postMessage('subtext-precache-japanese-fonts', [channel.port2]);
  } catch {
    finish(false);
  }
}

export function registerOfflineShell(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const workers = navigator.serviceWorker;
  const register = () => {
    void workers.register('/sw.js').catch(() => {
      // The application still works when offline installation is unavailable.
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });

  // On the first visit the registration can activate before it controls this page.
  void workers.ready.then((activeRegistration) => {
    registration = activeRegistration;
    precacheJapaneseFonts();
  });
  workers.addEventListener('controllerchange', () => precacheJapaneseFonts());
  window.addEventListener('online', () => {
    if (!registration?.active) register();
    else precacheJapaneseFonts(true);
  });
}
