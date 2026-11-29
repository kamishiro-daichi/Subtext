import type { Language } from '../i18n';
import { twinLedger } from '../i18n/twin-ledger';
import type { Listener } from '../twin/personas';
import { button, element } from './dom';

export function personaSwitch(lang: Language, you: string, selected: Listener, change: (person: Listener) => void,
  order: readonly Listener[] = ['alex', 'mika', 'you']): HTMLElement {
  const group = element('div', 'persona');
  const label = twinLedger[lang].listeningAs;
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  group.append(element('span', 'persona-label', label));
  const buttons = element('span', 'persona-options');
  for (const person of order) {
    const control = button(({ alex: 'Alex', mika: 'Mika', you })[person], () => {
      for (const other of buttons.children) other.setAttribute('aria-pressed', String(other === control));
      change(person);
    }, 'button');
    control.setAttribute('aria-pressed', String(person === selected));
    buttons.append(control);
  }
  group.append(buttons);
  return group;
}
