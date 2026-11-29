// Checks 1 and 2: on-device speech recognition from the mic and from a shared tab.
// Rule carried into the real app: if on-device recognition is not available, do not start.
// Never fall back to the browser's server-based recognition for other people's speech.

import { speechCtor } from './env';
import { setExtra, setResult } from './results';
import { byId, errorText, logLine, mmss, setText } from './ui';

const TWENTY_MINUTES = 20 * 60;

function lang(): string {
  return byId<HTMLSelectElement>('speech-lang').value;
}

export async function speechAvailability(language: string): Promise<string> {
  const SR = speechCtor();
  if (!SR) return 'no-speech-api';
  if (typeof SR.available === 'function') {
    return String(await SR.available({ langs: [language], processLocally: true }));
  }
  if (typeof SR.availableOnDevice === 'function') {
    return String(await SR.availableOnDevice(language));
  }
  return 'no-on-device-api';
}

async function speechInstall(language: string): Promise<boolean> {
  const SR = speechCtor();
  if (typeof SR?.install === 'function') {
    // Reported: install() fails unless processLocally is passed too.
    return Boolean(await SR.install({ langs: [language], processLocally: true }));
  }
  if (typeof SR?.installOnDevice === 'function') {
    return Boolean(await SR.installOnDevice(language));
  }
  return false;
}

/** Creates a recognizer that is guaranteed to run on-device, or returns null. */
function localRecognizer(language: string, interim: boolean): any | null {
  const SR = speechCtor();
  if (!SR) return null;
  const r = new SR();
  if (!('processLocally' in r)) return null; // this browser can only recognize in the cloud
  r.processLocally = true;
  r.lang = language;
  r.continuous = true;
  r.interimResults = interim;
  r.maxAlternatives = 1;
  return r;
}

// ---- Check 1: microphone, long run with auto-restart ----

let mic: any = null;
let running = false;
let startedAt = 0;
let finals = 0;
let restarts = 0;
let ticker: number | undefined;
const errors: string[] = [];

function publishSpeechStats(): void {
  setExtra('speech', {
    lang: lang(),
    elapsedSec: startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0,
    finals,
    restarts,
    errors: errors.slice(-10),
  });
}

export async function checkSpeech(): Promise<void> {
  const a = await speechAvailability(lang());
  setText('speech-state', `available(${lang()}, processLocally) = ${a}`);
  if (a === 'available') return;
  if (a === 'downloadable' || a === 'downloading') {
    setResult('speech_local', 'warn', `Language pack is missing (${a}). Choose Install language pack.`);
  } else {
    setResult('speech_local', 'fail', `On-device recognition unavailable (${a})`);
  }
}

export async function installSpeech(): Promise<void> {
  setText('speech-state', 'Installing language pack…');
  try {
    const ok = await speechInstall(lang());
    setText('speech-state', ok ? 'Language pack installed' : 'Language pack installation failed');
  } catch (err) {
    setText('speech-state', `Installation error: ${errorText(err)}`);
  }
}

export async function startSpeech(): Promise<void> {
  if (running) return;
  const a = await speechAvailability(lang());
  if (a !== 'available') {
    setText('speech-state', `On-device recognition is unavailable (${a})`);
    setResult('speech_local', 'fail', `On-device recognition is unavailable (${a}). Meeting mode is disabled.`);
    return;
  }
  mic = localRecognizer(lang(), true);
  if (!mic) {
    setText('speech-state', 'This browser does not support processLocally');
    setResult('speech_local', 'fail', 'processLocally unavailable');
    return;
  }
  running = true;
  startedAt = Date.now();
  finals = 0;
  restarts = 0;
  errors.length = 0;

  mic.onresult = (e: any) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      if (res.isFinal) {
        finals++;
        setText('speech-finals', String(finals));
        logLine('speech-log', res[0].transcript, 40); // shown on screen only, never copied
      }
    }
  };
  mic.onerror = (e: any) => {
    errors.push(String(e.error));
    logLine('speech-log', `[error] ${e.error}`, 40);
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'language-not-supported') {
      running = false;
      setResult('speech_local', 'fail', `Error: ${e.error}`);
    }
  };
  mic.onend = () => {
    if (!running) return;
    restarts++;
    setText('speech-restarts', String(restarts));
    window.setTimeout(() => {
      try {
        mic.start();
      } catch (err) {
        errors.push(errorText(err));
      }
    }, 250);
  };

  mic.start();
  setText('speech-state', 'Listening on this device');
  ticker = window.setInterval(() => {
    const sec = (Date.now() - startedAt) / 1000;
    setText('speech-elapsed', mmss(sec));
    publishSpeechStats();
    if (sec >= TWENTY_MINUTES && finals > 0) {
      setResult('speech_local', 'pass', `${mmss(sec)} elapsed, final sentences ${finals}, restarts ${restarts}`);
    } else if (finals > 0) {
      setResult('speech_local', 'warn', `Running ${mmss(sec)} / 20:00 (final sentences ${finals}, restarts ${restarts})`);
    }
  }, 1000);
}

export function stopSpeech(): void {
  running = false;
  window.clearInterval(ticker);
  try {
    mic?.stop();
  } catch {
    /* already stopped */
  }
  setText('speech-state', 'Stopped');
  publishSpeechStats();
}

// ---- Check 2: audio from a shared tab ----

let tabRec: any = null;
let tabStream: MediaStream | null = null;

export async function startTab(): Promise<void> {
  const a = await speechAvailability(lang());
  if (a !== 'available') {
    setText('tab-state', `On-device recognition is unavailable (${a})`);
    setResult('tab_audio', 'fail', `On-device recognition unavailable (${a})`);
    return;
  }
  try {
    tabStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
  } catch (err) {
    setText('tab-state', `Tab sharing did not start: ${errorText(err)}`);
    return;
  }
  const track = tabStream.getAudioTracks()[0];
  if (!track) {
    setText('tab-state', 'No audio track. Select the tab again and enable Share tab audio.');
    setResult('tab_audio', 'fail', 'No audio track');
    tabStream.getTracks().forEach((t) => t.stop());
    return;
  }
  tabRec = localRecognizer(lang(), false);
  if (!tabRec) {
    setResult('tab_audio', 'fail', 'processLocally unavailable');
    return;
  }
  let tabFinals = 0;
  tabRec.onresult = (e: any) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) {
        tabFinals++;
        setText('tab-state', `Final sentences recognized from tab audio on this device: ${tabFinals}`);
        setResult('tab_audio', 'pass', `Final sentences with start(track) and processLocally: ${tabFinals}`);
        setExtra('tabAudio', { finals: tabFinals });
      }
    }
  };
  tabRec.onerror = (e: any) => {
    setText('tab-state', `Error: ${e.error}`);
    setResult('tab_audio', 'fail', `Error: ${e.error}`);
  };
  try {
    tabRec.start(track); // start(undefined) throws, so only call with a real track
    setText('tab-state', 'Listening to tab audio…');
  } catch (err) {
    setText('tab-state', `start(track) failed: ${errorText(err)}`);
    setResult('tab_audio', 'fail', `start(track) unavailable: ${errorText(err)}`);
  }
}

export function stopTab(): void {
  try {
    tabRec?.stop();
  } catch {
    /* already stopped */
  }
  tabStream?.getTracks().forEach((t) => t.stop());
  setText('tab-state', 'Stopped');
}
