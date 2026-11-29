import type { createAi } from '../ai';
import type { TranslationLanguage } from '../ai/guard';
import { translateLine } from '../ai/translation';
import { interpreterMessages } from '../i18n/interpreter';
import type { Language } from '../rules';
import type { Settings } from '../store';
import { button, element } from '../ui/dom';
import { interpreterView } from '../ui/interpreter';
import { openDialog } from '../ui/overlays';
import type { ToastOptions } from '../ui/toast';
import { canRecord, startClips } from './audio';
import { installSpeech, speechAvailability } from '../speech';
import { speechRoute, startInterpreterSpeech } from './speech';
import { deviceStatus } from './status';
import { canShareTab, shareTabAudio } from './tab';

type Ai = ReturnType<typeof createAi>;
type Messages = (typeof interpreterMessages)[Language];
/** How the other person's voice reaches the screen: on this device, through the browser's service, as clips, or typed. */
type Route = 'device' | 'cloud' | 'audio' | 'none';

/** What the interpreter needs from the app around it. */
export interface InterpreterHost {
  root: HTMLElement;
  ai: Ai;
  settings(): Settings;
  /** Keeps a changed preference on this device (the watch mode display). */
  saveSettings(next: Settings): Promise<void>;
  /** The age and region confirmation that comes before any cloud use (AGENTS rule 5). */
  eligibility(): { field: HTMLElement; eligible(): boolean; save(): Promise<void> };
  context(): { ownName?: string; registeredNames: readonly string[] };
  status(message: string, options?: ToastOptions): void;
  source(value: string): void;
  /** Puts the interpreter on screen; `stop` runs when the screen is left. */
  show(main: HTMLElement, stop: () => void): void;
  goHome(): void;
}

/**
 * Other people's voice and words may reach the cloud only when the project is on the paid Gemini tier, where Google
 * does not use them to improve its products (AGENTS rule 20). The build says so; the default is off.
 */
const paidCloud = import.meta.env.VITE_INTERPRETER_CLOUD === 'paid';

async function hearingRoute(from: Language, ai: Ai): Promise<Route> {
  const heard = await speechRoute(from);
  const speech = heard === 'cloud' && !paidCloud ? 'none' : heard;
  if (speech !== 'none') return speech;
  // A browser that cannot listen (Firefox, Brave) records short clips for Gemini instead, if the cloud is set up.
  // One that cannot do that either still works: the user types what the other person said.
  return paidCloud && canRecord() && ai.status().cloudConfigured ? 'audio' : 'none';
}

/**
 * The language to read in. An English speaker who reads English gets plain English: nothing is translated, the screen
 * says what a line means and what each reply does. Anyone whose own language differs gets the translation.
 */
function readingLanguage(settings: Settings, from: Language): TranslationLanguage {
  if (settings.uiLanguage !== from) return settings.uiLanguage;
  return settings.myLanguage && settings.myLanguage !== from ? settings.myLanguage : from;
}

function targetChoice(t: Messages, from: Language, preferred: TranslationLanguage): { label: HTMLElement; select: HTMLSelectElement } {
  const select = element('select');
  select.id = 'interpreter-target';
  for (const code of ['en', 'ja', 'es'] as const) {
    // The language that is spoken is offered only as plain English, for a listener who reads the same language.
    if (code === from && from !== 'en') continue;
    const option = element('option', '', code === from ? t.plainEnglish : t.languages[code]);
    option.value = code;
    option.selected = code === preferred;
    select.append(option);
  }
  const label = element('label', 'field');
  label.append(element('span', 'field-label', t.showIn), select);
  return { label, select };
}

/**
 * What to listen to. A call in another tab can be heard directly, but only where recognition runs on this device:
 * the sound of a shared tab must never reach a speech service.
 */
function sourceChoice(t: Messages, route: Route): { label: HTMLElement; note: HTMLElement; tab(): boolean; watch(): boolean } | null {
  if (route !== 'device' || !canShareTab()) return null;
  const select = element('select');
  select.id = 'interpreter-source';
  for (const [value, text] of [['mic', t.sourceMic], ['tab', t.sourceTab], ['video', t.sourceVideo]] as const) {
    const option = element('option', '', text);
    option.value = value;
    select.append(option);
  }
  const label = element('label', 'field');
  label.append(element('span', 'field-label', t.listenTo), select);
  const note = element('p', 'interpreter-note', t.tabNote);
  note.hidden = true;
  select.addEventListener('change', () => {
    note.textContent = select.value === 'video' ? `${t.videoNote} ${t.tabNote}` : t.tabNote;
    note.hidden = select.value === 'mic';
  });
  return { label, note, tab: () => select.value !== 'mic', watch: () => select.value === 'video' };
}

/** The lines of the sheet that say, before anything is heard, what goes where. */
function setupNotes(t: Messages, route: Route, aiCloud: boolean): string[] {
  const anyCloud = route === 'cloud' || route === 'audio' || aiCloud;
  if (!anyCloud) return [route === 'none' ? t.typedOnly : t.deviceNote];
  if (route === 'audio') return [t.voiceGemini, t.cloudUse];
  return [route === 'cloud' ? t.voiceCloud : '', aiCloud ? t.wordsCloud : '', t.cloudUse].filter(Boolean);
}

/**
 * The interpreter (AGENTS rule 20). The sheet says, before anything is heard, whether voice and words stay on this
 * device or go to the cloud here, and nothing starts without the user's agreement for this conversation.
 */
export async function launchInterpreter(from: Language, host: InterpreterHost): Promise<void> {
  const { root, ai } = host;
  const opener = root.querySelector('main');
  const route = await hearingRoute(from, ai);
  // Chrome has the recognizer but not this language's pack yet: it can be fetched from the sheet, once, on a click.
  const pack = route === 'none' ? await speechAvailability(from) : 'unavailable';
  const deviceAi = await ai.deviceAvailable(from);
  if (root.querySelector('main') !== opener || !opener) return;

  const settings = host.settings();
  const t = interpreterMessages[settings.uiLanguage];
  const aiCloud = paidCloud && (route === 'audio' || (!deviceAi && ai.status().cloudConfigured));
  const anyCloud = route === 'cloud' || route === 'audio' || aiCloud;
  const { label, select: target } = targetChoice(t, from, readingLanguage(settings, from));
  const gate = aiCloud && ai.status().cloudBlock === 'confirmation' ? host.eligibility() : null;
  const check = deviceStatus(t, { from, target, route, aiCloud, deviceAi });
  const source = sourceChoice(t, route);
  let tab: MediaStreamTrack | undefined;

  const dialog = openDialog(opener, t.setupTitle, (sheet) => {
    const body = element('div', 'interpreter-setup');
    body.append(label, ...(source ? [source.label, source.note] : []), check.list, check.missing, ...setupNotes(t, route, aiCloud).map((line) => element('p', '', line)));
    if (gate) body.append(gate.field);
    if (pack === 'downloadable' || pack === 'downloading') {
      const result = element('p', 'interpreter-note', pack === 'downloading' ? t.packDownloading : t.packNeeded);
      const fetch = button(t.packInstall, async () => {
        fetch.disabled = true;
        result.textContent = t.packDownloading;
        const installed = await installSpeech(from);
        if (installed) { sheet.close(); void launchInterpreter(from, host); return; }
        fetch.disabled = false;
        result.textContent = t.packFailed;
      });
      body.append(result, fetch);
    }
    const cancel = button(t.cancel, () => sheet.close());
    // The tab is chosen here, inside the click: the browser shows its picker only in answer to one.
    const start = async () => {
      if (source?.tab()) {
        const shared = await shareTabAudio();
        if ('failed' in shared) { source.note.textContent = shared.failed === 'silent' ? t.tabSilent : t.tabDenied; return; }
        tab = shared.track;
      }
      sheet.close('agreed');
    };
    const begin = button(anyCloud ? t.agree : t.begin, () => { void start(); }, 'button primary');
    if (gate) {
      begin.disabled = !gate.eligible();
      gate.field.addEventListener('change', () => { begin.disabled = !gate.eligible(); });
    }
    sheet.append(body, cancel, begin);
  });
  const agreed = await new Promise<boolean>((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'agreed'), { once: true });
  });
  if (!agreed || (gate && !gate.eligible()) || root.querySelector('main') !== opener) { tab?.stop(); return; }
  if (gate) await gate.save();
  if (aiCloud) await ai.refresh();

  const to = target.value as TranslationLanguage;
  host.source('rules');
  const open = () => {
    const view = interpreterView({
      lang: settings.uiLanguage, from, to,
      ...translators(host, { from, to, route, aiCloud }),
      interpret: (text, signal, earlier) => ai.interpret(text, from, to, aiCloud, signal, earlier),
      interpretClip: (clip, signal) => ai.interpretAudio(clip, from, to, aiCloud, signal),
      listen: (callbacks) => route === 'audio' ? startClips(callbacks)
        : route === 'none' ? Promise.resolve({ stop: () => undefined }) : startInterpreterSpeech(from, route, callbacks, tab),
      typedOnly: route === 'none',
      watch: source?.watch(),
      display: { count: host.settings().keepCount ?? 4, position: host.settings().keepPosition ?? 'below' },
      onDisplay: (display) => { void host.saveSettings({ ...host.settings(), keepCount: display.count, keepPosition: display.position }); },
      blocked: () => {
        const state = ai.status();
        return state.quotaLimited ? 'quota' : !state.configured || (aiCloud && !state.cloudAllowed) || (!aiCloud && !deviceAi) ? 'off' : null;
      },
      onSource: host.source,
      onEnd: host.goHome,
      // A shared tab is released when listening stops, so starting again asks which tab once more.
      onRestart: () => { if (tab) void launchInterpreter(from, host); else open(); },
    });
    host.show(view.main, view.stop);
  };
  open();
}

/**
 * The translations done on the device (rule 18), in both directions. Plain English needs neither: a line is not
 * translated, and the user's own words are already in the language they read.
 */
function translators(host: InterpreterHost, { from, to, route, aiCloud }: { from: Language; to: TranslationLanguage; route: Route; aiCloud: boolean }) {
  const { ai } = host;
  const onDevice = (original: string, source: Language, target: TranslationLanguage) =>
    translateLine({ original, from: source, to: target, context: host.context(), wholeLine: true }, ai.translateDevice)
      .then((line) => line && line.source !== 'original' ? line.text : null);
  const ownLanguage = to === 'es' || to === from ? null : to;
  return {
    // The whole line is translated: a phrase from the dictionary must not stand in for what was said.
    translate: route === 'device' && !aiCloud && to !== from ? (text: string) => onDevice(text, from, to) : undefined,
    // The user's own words become the other person's language on the device, whatever the route for hearing.
    compose: ownLanguage ? (text: string) => onDevice(text, ownLanguage, from) : undefined,
  };
}
