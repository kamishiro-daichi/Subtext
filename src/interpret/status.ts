import type { TranslationLanguage } from '../ai/guard';
import { translatorReady } from '../ai/translation';
import { isPlain } from './plain';
import type { interpreterMessages } from '../i18n/interpreter';
import type { Language } from '../rules';
import { element } from '../ui/dom';

type Messages = (typeof interpreterMessages)[keyof typeof interpreterMessages];

/**
 * What this device can do for an interpreted conversation, said before anything starts: how it listens, whether it
 * can translate, where the replies come from. Nothing is sent to find out.
 */
export function deviceStatus(t: Messages, state: {
  from: Language; target: HTMLSelectElement; route: 'device' | 'cloud' | 'audio' | 'none'; aiCloud: boolean; deviceAi: boolean;
}): { list: HTMLElement; missing: HTMLElement } {
  const list = element('ul', 'interpreter-status');
  const missing = element('p', 'interpreter-note');
  const refresh = async () => {
    const { from, target, route, aiCloud, deviceAi } = state;
    const plain = isPlain(from, target.value as TranslationLanguage);
    const translates = plain || await translatorReady(from, target.value as TranslationLanguage) || deviceAi;
    const listening = { device: t.onDevice, cloud: t.speechService, audio: t.geminiAudio, none: t.typeInstead }[route];
    const meaning: [string, string] = plain
      ? [t.checkMeaning, aiCloud ? t.plainCloud : deviceAi ? t.plainAi : t.plainRules]
      : [t.checkTranslation, translates ? t.onDevice : aiCloud ? t.viaGemini : t.notHere];
    const rows: [string, string][] = [
      [t.checkListening, listening],
      meaning,
      [t.checkReplies, aiCloud ? t.phrasesAndCloud : deviceAi ? t.phrasesAndAi : t.phrasesOnly],
    ];
    list.replaceChildren(...rows.map(([name, value]) => element('li', '', `${name}: ${value}`)));
    missing.textContent = translates || aiCloud ? '' : t.translationMissing;
    missing.hidden = !missing.textContent;
  };
  state.target.addEventListener('change', () => { void refresh(); });
  void refresh();
  return { list, missing };
}
