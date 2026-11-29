import type { Language } from '../i18n';
import { repairCopy } from '../i18n/repair';
import { chooseRepair, type RepairSlot, type SpokenRepair } from '../model/repair';
export type { RepairSlot } from '../model/repair';
import { button, element } from './dom';

export type RepairOutcome = (part: RepairSlot, gotIt: boolean) => void;

export function renderRepair(
  part: RepairSlot, uiLanguage: Language, spokenLanguage: Language, onOutcome: (gotIt: boolean) => void,
  recognized: string,
): HTMLElement {
  return renderSpokenRepair(chooseRepair(part, spokenLanguage, recognized), uiLanguage, spokenLanguage, onOutcome);
}

export function renderSpokenRepair(
  repair: SpokenRepair, uiLanguage: Language, spokenLanguage: Language, onOutcome: (gotIt: boolean) => void, confirmOnly = false,
): HTMLElement {
  const copy = repairCopy[uiLanguage];
  const group = element('section', 'repair');
  group.setAttribute('aria-label', copy.tryAsking);
  group.dataset.kind = repair.kind;
  const quote = element('blockquote', 'repair-phrase', repair.text);
  quote.lang = spokenLanguage;
  const actions = element('div', 'repair-controls');
  const result = element('p', 'repair-result');
  result.setAttribute('role', 'status');
  result.tabIndex = -1;
  let done = false;
  function answer(gotIt: boolean): void {
    if (done) return;
    done = true;
    result.textContent = gotIt ? copy.caught : copy.missed;
    result.focus({ preventScroll: true });
    actions.hidden = true;
    onOutcome(gotIt);
  }
  actions.append(button(copy.gotIt, () => answer(true)));
  if (!confirmOnly) actions.append(button(copy.stillLost, () => answer(false)));
  group.append(element('p', 'repair-title', copy.tryAsking), quote, actions, result);
  return group;
}


export function drawAutomaticRepair(row: HTMLElement, part: RepairSlot | undefined, uiLanguage: Language,
  spokenLanguage: Language, onOutcome: RepairOutcome | undefined, recognized: string): HTMLDetailsElement | undefined {
  const existing = row.querySelector<HTMLDetailsElement>('.automatic-repair');
  if (!part || !onOutcome) {
    existing?.remove();
    return;
  }
  const key = JSON.stringify([part.id, part.kind, part.text, part.previous, part.supersededBy]);
  if (existing?.dataset.repairKey === key) return existing;
  const repair = renderRepair(part, uiLanguage, spokenLanguage, (gotIt) => onOutcome(part, gotIt), recognized);
  repair.querySelector('.repair-title')?.remove();
  const details = element('details', 'automatic-repair');
  details.dataset.repairKey = key;
  details.append(element('summary', undefined, repairCopy[uiLanguage].tryAsking), repair);
  if (existing) existing.replaceWith(details);
  else row.insertBefore(details, row.querySelector('.row-original-panel'));
  return details;
}
