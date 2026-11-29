import { lookupTermById } from '../dict';
import type { Language } from '../i18n';
import { helpMessages } from '../i18n/help';
import { twinMessages } from '../i18n/twin';
import { twinLedger } from '../i18n/twin-ledger';
import { flagLine, predictUnknown, type TwinLine, type TwinState } from '../twin';
import { element } from './dom';

export interface LineAdvice {
  reasons: string[];
  glosses: { term: string; plain: string }[];
}

export function lineAdvice(twin: TwinState, lines: readonly TwinLine[], lang: Language): LineAdvice {
  const reasons = new Set<string>();
  const glosses = new Map<string, {term: string; plain: string}>();
  if (twin.enabled) for (const line of lines) {
    for (const reason of flagLine(twin, line).reasons) {
      if (reason.kind === 'feature') reasons.add(twinMessages[lang].reasonWords[reason.feature]);
      else {
        const word = lookupTermById(reason.termId);
        if (word) reasons.add(twinLedger[lang].word + word.entry.term);
      }
    }
    for (const id of line.termIds) {
      const word = lookupTermById(id)?.entry;
      if (word && glosses.size < 2 && predictUnknown(twin, id, word.level)) {
        glosses.set(id, { term: word.term, plain: word.gloss });
      }
    }
  }
  return { reasons: [...reasons], glosses: [...glosses.values()] };
}

export function markTwinRow(row: HTMLElement, advice: LineAdvice, lang: Language): void {
  row.querySelector('.row-reason')?.remove();
  row.querySelector('.row-gloss')?.remove();
  if (advice.reasons.length) row.querySelector('.row-kind')?.append(element('span', 'row-reason', helpMessages[lang].watch + (lang === 'ja' ? '：' : ': ') + advice.reasons.join(', ')));
  if (!advice.glosses.length) return;
  const gloss = element('p', 'row-gloss');
  for (const { term, plain } of advice.glosses) {
    const line = element('span');
    line.append(element('b', '', term), ' ', plain);
    gloss.append(line);
  }
  const panel = row.querySelector('.row-original-panel');
  row.insertBefore(gloss, panel);
}
