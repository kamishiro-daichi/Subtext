import type { Translate } from '../ai/translation';
import type { TranslationLanguage } from '../ai/guard';
import type { Language, RuleContext } from '../rules';
import { translationMessages } from '../i18n/translation';
import { element, button } from './dom';
import './translation.css';

export type TranslationControl = (original: string, plain?: string, compact?: boolean) => HTMLElement;
let translationSequence = 0;

export function translationControls(lang: Language, from: Language, to: TranslationLanguage,
  context: RuleContext, nano: Translate, onDevice: () => void): TranslationControl {
  const t = translationMessages[lang];
  return (original, plain, compact = false) => {
    const group = element('div', 'row-translation');
    const label = t.inLanguage.replace('{language}', t.names[to]);
    const output = element('div', 'translation-output');
    output.id = 'translation-' + ++translationSequence;
    output.hidden = true;
    output.setAttribute('role', 'status');
    let loaded = false;
    const control = button(label, async () => {
      output.hidden = !output.hidden;
      control.setAttribute('aria-expanded', String(!output.hidden));
      if (output.hidden || loaded) return;
      loaded = true;
      output.textContent = t.pending;
      const result = await import('../ai/translation').then(({ translateLine }) =>
        translateLine({ original, plain, from, to, context }, nano)).catch(() => null);
      if (!group.isConnected) return;
      if (!result) {
        loaded = false;
        output.textContent = t.unavailable;
        return;
      }
      const words = element('p', 'row-translation-text', result.text);
      words.lang = to;
      output.replaceChildren(words);
      if (result.source === 'nano' || result.source === 'translator') {
        output.append(element('small', 'ai-detail', t[result.source]));
        if (!output.hidden) onDevice();
      }
    }, 'button link-button translation-toggle');
    if (compact) {
      control.setAttribute('aria-label', label);
      control.title = label;
      control.replaceChildren();
      // A globe keeps the short end sheet within its word budget. Its name is the same as the full control.
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('width', '20');
      icon.setAttribute('height', '20');
      icon.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(icon.namespaceURI, 'path');
      path.setAttribute('d', 'M2 12h20M12 2c-5 5-5 15 0 20 5-5 5-15 0-20z M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0z');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.6');
      icon.append(path);
      control.append(icon);
    }
    control.setAttribute('aria-expanded', 'false');
    control.setAttribute('aria-controls', output.id);
    group.append(control, output);
    return group;
  };
}
