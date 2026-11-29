import type { Language } from '../i18n';
import { readbackCopy } from '../i18n/readback';
import { jaReadbackUnits } from '../rules/ja/readback-units';
import { escapeRegExp } from '../rules/matching';
import type { LedgerPin, Pin } from '../rules/types';

const units: Record<Language, string> = {
  en: '(?:\\s(?:dollars?|euros?|pounds?|yen|people|percent|minutes?|hours?|days?|weeks?|items?|copies|units?)|%)?',
  ja: jaReadbackUnits,
};

/**
 * A line the user can say back to confirm a pin (docs/MEMORY.md section 2). Built by rules from the pin,
 * never by a model, and only from words that were actually said (AGENTS rule 10): every value it
 * quotes must appear in the pin's evidence. The user says it; Subtext never speaks for them.
 */
export function readbackLine(pin: Pin | LedgerPin, lang: Language): string | undefined {
  const copy = readbackCopy[lang];
  const said = (value: string | undefined) => {
    const trimmed = value?.trim().replace(/[.!?。！？、,]+$/u, '');
    return trimmed && pin.evidence.includes(trimmed) ? trimmed : undefined;
  };
  const when = said(pin.dueText) ?? said(pin.clockText);
  const fill = (template: string, values: Record<string, string>) =>
    template.replace(/\{(\w+)\}/gu, (_, key: string) => values[key]);
  switch (pin.kind) {
    case 'question_to_me':
    case 'request': {
      const what = said(pin.what);
      if (what && when) return fill(copy.task, { what, when });
      // A plain question to the user needs an answer, not a readback.
      return when && pin.kind === 'request' ? fill(copy.when, { when }) : undefined;
    }
    case 'deadline':
      return when ? fill(copy.when, { when }) : undefined;
    case 'condition': {
      const condition = said(pin.condition);
      return condition ? fill(copy.condition, { condition }) : undefined;
    }
    case 'correction': {
      const previous = said(pin.previous);
      const current = pin.previousSlot === 'clock' ? said(pin.clockText) : pin.previousSlot === 'due' ? said(pin.dueText) : undefined;
      return previous && current ? fill(copy.changed, { previous, current }) : undefined;
    }
    case 'number': {
      const digits = said('numberText' in pin ? pin.numberText : undefined);
      if (!digits) return undefined;
      // Keep the currency or unit that was said with the number (for example "40 dollars" or "$40").
      const spoken = pin.evidence.match(new RegExp('[$€£¥]?' + escapeRegExp(digits) + units[lang], 'u'))?.[0];
      return fill(copy.number, { number: spoken ?? digits });
    }
    default:
      return undefined;
  }
}
