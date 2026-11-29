import { button, element } from './dom';
import './toast.css';

const TOAST_DURATION_MS = 6_000;

export interface ToastOptions {
  kind?: 'success' | 'error';
  action?: { label: string; run: () => void };
}

export function createToastRegion(dismissLabel: () => string) {
  const region = element('div', 'toast-region');
  region.setAttribute('role', 'status');
  region.setAttribute('aria-atomic', 'false');
  const persistent = new Map<string, () => void>();
  const actions = new Set<() => void>();

  function show(message: string, options: ToastOptions = {}): () => void {
    const { kind = 'success', action } = options;
    const existing = kind === 'error' && !action ? persistent.get(message) : undefined;
    if (existing) return existing;

    const toast = element('div', 'toast');
    const controls = element('div', 'toast-controls');
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      clearTimeout(timer);
      toast.remove();
      actions.delete(dismiss);
      if (persistent.get(message) === dismiss) persistent.delete(message);
    };

    toast.append(element('p', '', message), controls);
    if (action) actions.add(dismiss);
    if (action) controls.append(button(action.label, () => {
      if (dismissed) return;
      dismiss();
      action.run();
    }));
    controls.append(button(dismissLabel(), dismiss, 'link-button'));
    region.append(toast);

    if (kind === 'success') timer = setTimeout(dismiss, TOAST_DURATION_MS);
    else if (!action) persistent.set(message, dismiss);
    return dismiss;
  }

  return {
    element: region, show,
    dismissActions() {
      for (const dismiss of actions) dismiss();
    },
  };
}
