// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { messages } from '../src/i18n';
import { confirmDialog, sourceDialog } from '../src/ui/overlays';
import { openTermSheet } from '../src/ui/term-sheet';
import { createToastRegion } from '../src/ui/toast';

const copy = messages.en;

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

function buttonWithText(parent: HTMLElement, label: string): HTMLButtonElement {
  const button = Array.from(parent.querySelectorAll('button')).find((item) => item.textContent === label);
  if (!button) throw new Error(`Missing button: ${label}`);
  return button;
}

it('focuses the safe action and restores the opener on either confirmation outcome', async () => {
  const parent = document.body.appendChild(document.createElement('main'));
  const opener = parent.appendChild(document.createElement('button'));
  const options = {
    title: copy.recordDelete, message: copy.confirmDeleteRecord,
    confirmLabel: copy.recordDelete, cancelLabel: copy.cancel,
  };
  for (const confirmed of [false, true]) {
    const result = confirmDialog(parent, options, opener);
    const dialog = parent.querySelector('dialog')!;
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('h2')?.id).toBe(dialog.getAttribute('aria-labelledby'));
    expect(document.activeElement).toBe(buttonWithText(dialog, copy.cancel));
    buttonWithText(dialog, confirmed ? copy.recordDelete : copy.cancel).click();
    expect(await result).toBe(confirmed);
    expect(dialog.isConnected).toBe(false);
    expect(document.activeElement).toBe(opener);
  }
});

it('shows the source of the last result and explains the three states', async () => {
  const opener = document.body.appendChild(document.createElement('button'));
  sourceDialog(document.body, copy, copy.sourceDevice, opener);
  const dialog = document.body.querySelector('dialog')!;
  expect(dialog.querySelector('.source-latest strong')?.textContent).toBe(copy.sourceDevice);
  expect(Array.from(dialog.querySelectorAll('dt'), (node) => node.textContent)).toEqual([
    copy.sourceRules, copy.sourceDevice, copy.sourceCloud,
  ]);
  const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }));
  buttonWithText(dialog, copy.close).click();
  await closed;
  expect(document.activeElement).toBe(opener);
});

it('dismisses success at six seconds and preserves errors until dismissal', () => {
  vi.useFakeTimers();
  const toasts = createToastRegion(() => copy.dismiss);
  document.body.append(toasts.element);
  expect(toasts.element.getAttribute('role')).toBe('status');
  toasts.show(copy.recordSaved);
  toasts.show(copy.deleteFailed, { kind: 'error' });
  toasts.show(copy.deleteFailed, { kind: 'error' });
  expect(toasts.element.children).toHaveLength(2);
  vi.advanceTimersByTime(5_999);
  expect(toasts.element.textContent).toContain(copy.recordSaved);
  vi.advanceTimersByTime(1);
  expect(toasts.element.textContent).not.toContain(copy.recordSaved);
  vi.advanceTimersByTime(60_000);
  expect(toasts.element.textContent).toContain(copy.deleteFailed);
  buttonWithText(toasts.element, copy.dismiss).click();
  expect(toasts.element.children).toHaveLength(0);
});

it('runs each undo action at most once and drops actions when they expire', () => {
  vi.useFakeTimers();
  const toasts = createToastRegion(() => copy.dismiss);
  const undo = vi.fn();
  toasts.show('Pin removed.', { action: { label: 'Undo', run: undo } });
  document.body.append(toasts.element);
  const control = buttonWithText(toasts.element, 'Undo');
  control.click();
  control.click();
  expect(undo).toHaveBeenCalledOnce();
  expect(toasts.element.children).toHaveLength(0);
  toasts.show('Pin removed.', { action: { label: 'Undo', run: undo } });
  const expired = buttonWithText(toasts.element, 'Undo');
  vi.advanceTimersByTime(6_000);
  expired.click();
  expect(toasts.element.children).toHaveLength(0);
  expect(undo).toHaveBeenCalledOnce();
});

it('opens a focused offline term sheet and reveals the hints in order', async () => {
  const opener = document.body.appendChild(document.createElement('button'));
  opener.focus();
  const save = vi.fn(async () => {});
  const dialog = openTermSheet(document.body, { copy, language: 'en', term: 'BURNDOWN CHART', saved: () => false, save });
  expect(dialog.querySelector('h2')?.textContent).toBe('Burn-down chart');
  expect(dialog.querySelector('form, input, datalist, .word-book')).toBeNull();
  const headings = () => Array.from(dialog.querySelectorAll('h3'), (node) => node.textContent);
  expect(headings()).toEqual([copy.hintStageOne]);
  buttonWithText(dialog, copy.hintAnother).click();
  expect(headings()).toEqual([copy.hintStageOne, copy.hintStageTwo]);
  buttonWithText(dialog, copy.hintShowMeaning).click();
  expect(headings()).toEqual([copy.hintStageOne, copy.hintStageTwo, copy.hintMeaning]);
  buttonWithText(dialog, copy.hintSave).click();
  await vi.waitFor(() => expect(buttonWithText(dialog, copy.hintSaved).disabled).toBe(true));
  expect(save).toHaveBeenCalledExactlyOnceWith({ term: 'Burn-down chart', language: 'en' });
  const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }));
  buttonWithText(dialog, copy.close).click();
  await closed;
  expect(document.activeElement).toBe(opener);
});

it('keeps a prefilled dictionary miss usable with no inference or save action', () => {
  const save = vi.fn(async () => {});
  const dialog = openTermSheet(document.body, { copy, language: 'en', term: 'Fictional term', saved: () => false, save });
  expect(dialog.textContent).toContain(copy.hintMiss);
  expect(Array.from(dialog.querySelectorAll('button'), (item) => item.textContent)).toEqual([copy.close]);
  expect(save).not.toHaveBeenCalled();
});
