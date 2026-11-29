import { lookupTerm } from '../dict';
import type { Copy, Language } from '../i18n';
import type { WordEntry } from '../store';
import { button, element } from './dom';
import { openDialog } from './overlays';
import { createToastRegion } from './toast';

interface TermSheetOptions {
  copy: Copy;
  language: Language;
  term: string;
  opener?: HTMLElement;
  onHint?: (term: string, stage: 'opened' | 'second' | 'meaning') => void;
  saved: (term: string) => boolean;
  save: (entry: WordEntry) => Promise<void>;
}

export function openTermSheet(parent: HTMLElement, { copy, language, term, opener, saved, save, onHint }: TermSheetOptions): HTMLDialogElement {
  const entry = lookupTerm(term, language);
  const dialog = openDialog(parent, entry?.term ?? term, (sheet) => {
    const close = button(copy.close, () => sheet.close(), 'link-button');
    const controls = element('div', 'button-row');
    if (!entry) {
      sheet.append(element('p', '', copy.hintMiss), close);
      return;
    }

    onHint?.(entry.term, 'opened');
    const stages = element('ol', 'hint-stages');
    stages.setAttribute('aria-live', 'polite');
    const addStage = (label: string, text: string) => {
      const item = element('li', 'hint-stage');
      item.append(element('h3', '', label), element('p', '', text));
      stages.append(item);
    };
    const toasts = createToastRegion(() => copy.dismiss);
    const add = button(copy.hintSave, async () => {
      add.disabled = true;
      try {
        await save({ term: entry.term, language });
        add.textContent = copy.hintSaved;
      } catch {
        add.disabled = false;
        toasts.show(copy.hintSaveFailed, { kind: 'error' });
      }
    });
    let hintTwoRevealed = false;
    const next = button(copy.hintAnother, () => {
      if (!hintTwoRevealed) {
        onHint?.(entry.term, 'second');
        addStage(copy.hintStageTwo, entry.hint2);
        next.textContent = copy.hintShowMeaning;
        hintTwoRevealed = true;
        return;
      }
      onHint?.(entry.term, 'meaning');
      addStage(copy.hintMeaning, entry.meaning);
      if (saved(entry.term)) {
        add.disabled = true;
        add.textContent = copy.hintSaved;
      }
      next.replaceWith(add);
      (add.disabled ? close : add).focus();
    });
    addStage(copy.hintStageOne, entry.hint1);
    controls.append(next, close);
    sheet.append(stages, controls, toasts.element);
  }, opener);
  dialog.classList.add('term-sheet');
  dialog.id = 'term-hint';
  return dialog;
}
