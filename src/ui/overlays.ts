import type { Copy } from '../i18n';
import { button, element } from './dom';
import './overlays.css';

let nextDialogId = 0;

export function openDialog(
  parent: HTMLElement,
  title: string,
  build: (dialog: HTMLDialogElement) => void,
  opener: Element | null = document.activeElement,
): HTMLDialogElement {
  const dialog = element('dialog', 'sheet');
  const heading = element('h2', '', title);
  heading.id = `dialog-title-${nextDialogId++}`;
  heading.tabIndex = -1;
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.append(heading);
  build(dialog);
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  }, { once: true });
  parent.append(dialog);
  dialog.showModal();
  (dialog.querySelector<HTMLElement>('[autofocus]') ?? heading).focus();
  return dialog;
}

interface Confirmation {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
}

export function confirmDialog(
  parent: HTMLElement,
  { title, message, confirmLabel, cancelLabel }: Confirmation,
  opener?: HTMLElement,
): Promise<boolean> {
  const dialog = openDialog(parent, title, (sheet) => {
    const controls = element('div', 'button-row');
    const cancel = button(cancelLabel, () => sheet.close());
    cancel.setAttribute('autofocus', '');
    controls.append(cancel, button(confirmLabel, () => sheet.close('confirmed'), 'button button-dark'));
    sheet.append(element('p', '', message), controls);
  }, opener);
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirmed'), { once: true });
  });
}

export function sourceDialog(parent: HTMLElement, copy: Copy, current: string, opener: HTMLElement): void {
  openDialog(parent, copy.sourceExplanationTitle, (sheet) => {
    const states = element('dl', 'source-states');
    for (const [label, description] of [
      [copy.sourceRules, copy.sourceRulesDescription],
      [copy.sourceDevice, copy.sourceDeviceDescription],
      [copy.sourceCloud, copy.sourceCloudDescription],
    ]) {
      const state = element('div');
      state.append(element('dt', '', label), element('dd', '', description));
      states.append(state);
    }
    const latest = element('p', 'source-latest');
    latest.append(element('span', '', copy.sourceLastRun), element('strong', '', current));
    sheet.append(latest, states, button(copy.close, () => sheet.close()));
  }, opener);
}
