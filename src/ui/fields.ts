import type { TranslationLanguage } from '../ai/guard';
import { languageNames } from '../i18n';
import { element } from './dom';

/** Labelled form controls shared by Start and Settings. Each label is tied to its control by id. */

export function selectLanguage<T extends TranslationLanguage>(labelText: string, id: string, current: T,
  names: Readonly<Record<string, string>> = languageNames) {
  const field = element('div', 'field language-field');
  const label = element('label', 'field-label', labelText);
  const select = element('select');
  select.id = id;
  label.htmlFor = select.id;
  for (const [code, name] of Object.entries(names)) {
    const option = element('option', '', name);
    option.value = code;
    option.lang = code;
    select.append(option);
  }
  select.value = current;
  field.append(label, select);
  return { field, select, value: () => select.value as T };
}

export function checkbox(text: string, id: string, checked: boolean) {
  const label = element('label', 'check-row');
  const input = element('input');
  input.id = id;
  input.type = 'checkbox';
  input.checked = checked;
  label.htmlFor = input.id;
  label.append(input, element('span', '', text));
  return { label, input };
}

export function textField(text: string, id: string, value: string, max: number) {
  const field = element('div', 'field');
  const label = element('label', 'field-label', text);
  const input = element('input');
  input.type = 'text';
  input.id = id;
  input.value = value;
  input.maxLength = max;
  input.autocomplete = 'off';
  label.htmlFor = input.id;
  field.append(label, input);
  return { field, input };
}
