import { dictionary, lookupTerm, parseTermHint, type TermHint } from '../dict';
import type { Copy, Language } from '../i18n';
import type { WordEntry } from '../store';
import { button, element } from './dom';

type InferenceSource = 'on_device' | 'in_cloud';

interface HintOptions {
  words: readonly WordEntry[];
  onHint?: (term: string, stage: 'opened' | 'second' | 'meaning') => void;
  save(entry: WordEntry): Promise<void>;
  askAi?(term: string): Promise<{ text: string; source: InferenceSource } | null>;
  onSource?(source: 'rules' | InferenceSource): void;
}

let nextSearchId = 0;

export function hintView(copy: Copy, lang: Language, options: HintOptions): HTMLElement {
  const view = element('section', 'hint-view');
  const form = element('form', 'hint-search');
  const input = element('input', 'hint-query');
  input.type = 'search';
  input.id = `hint-query-${nextSearchId++}`;
  input.maxLength = 64;
  input.required = true;
  input.autocomplete = 'off';
  input.spellcheck = false;
  const label = element('label', undefined, copy.hintSearchLabel);
  label.htmlFor = input.id;
  const names = element('datalist');
  names.id = `${input.id}-terms`;
  input.setAttribute('list', names.id);
  for (const entry of dictionary(lang)) {
    const suggestion = element('option');
    suggestion.value = entry.term;
    names.append(suggestion);
  }
  const submit = element('button', 'button', copy.hintSearch);
  submit.type = 'submit';
  form.append(label, input, names, submit);

  const result = element('section', 'hint-result');
  const status = element('p', 'hint-status');
  status.setAttribute('role', 'status');
  const wordBook = element('section', 'word-book');
  const words = new Map(options.words.filter((entry) => entry.language === lang).map((entry) => [entry.term, entry]));
  let selection = 0;

  function renderWordBook(): void {
    const list = element('ul', 'word-list');
    for (const term of [...words.keys()].sort((a, b) => a.localeCompare(b, lang))) {
      const row = element('li');
      row.append(button(term, () => {
        showTerm(term);
        focusResult();
      }, 'term-link'));
      list.append(row);
    }
    wordBook.replaceChildren(
      element('h2', undefined, copy.hintWordBook),
      list.childElementCount ? list : element('p', 'word-list-empty', copy.hintWordBookEmpty),
    );
  }

  function focusResult(): void {
    const heading = result.querySelector('h2');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  }

  function renderHints(term: string, hint: TermHint, source?: InferenceSource): void {
    const values = [hint.hint1, hint.hint2, hint.meaning];
    const labels = [copy.hintStageOne, copy.hintStageTwo, copy.hintMeaning];
    const stack = element('ol', 'hint-stages');
    stack.setAttribute('aria-live', 'polite');
    const tools = element('div', 'hint-tools');
    let step = 0;
    let savePending = false;
    const save = button(copy.hintSave, async () => {
      if (savePending || words.has(term)) return;
      const savedSelection = selection;
      savePending = true;
      save.disabled = true;
      try {
        const entry: WordEntry = { term, language: lang, ...(source ? { generated: { hint, source } } : {}) };
        await options.save(entry);
        words.set(term, entry);
        renderWordBook();
        if (savedSelection === selection) status.textContent = copy.hintSaved;
      } catch {
        if (savedSelection === selection) status.textContent = copy.hintSaveFailed;
        save.disabled = false;
      } finally {
        savePending = false;
      }
    });
    const next = button(labels[0], () => {
      if (!source) options.onHint?.(term, step === 2 ? 'meaning' : step === 1 ? 'second' : 'opened');
      const row = element('li', 'hint-stage');
      row.append(element('h3', undefined, labels[step]), element('p', undefined, values[step]));
      if (source) {
        const place = source === 'on_device' ? copy.sourceDevice : copy.sourceCloud;
        row.append(element('span', 'source-badge', `${copy.aiAdjusted} · ${place}`));
      }
      stack.append(row);
      step += 1;
      if (step < values.length) {
        next.textContent = labels[step];
        return;
      }
      if (words.has(term)) {
        const saved = element('span', 'hint-saved', copy.hintSaved);
        saved.tabIndex = -1;
        tools.replaceChildren(saved);
        saved.focus();
        return;
      }
      tools.replaceChildren(save);
      save.focus();
    });
    tools.append(next);
    result.replaceChildren(element('h2', 'hint-term', term), stack, tools);
  }

  function showTerm(term: string, typed = false): void {
    const chosen = ++selection;
    options.onSource?.('rules');
    status.textContent = '';
    const offline = lookupTerm(term, lang);
    if (offline) {
      renderHints(offline.term, offline);
      return;
    }
    const saved = words.get(term)?.generated;
    if (saved) {
      renderHints(term, saved.hint, saved.source);
      options.onSource?.(saved.source);
      return;
    }

    result.replaceChildren(
      element('h2', 'hint-term', term),
      element('p', undefined, copy.hintMiss),
    );
    const askAi = options.askAi;
    if (!typed || !askAi) return;

    if (!/^[\p{L}\p{M}][\p{L}\p{M}\p{N}+-]{0,63}$/u.test(term.normalize('NFKC'))) {
      result.append(element('p', undefined, copy.hintOneWord));
      return;
    }

    const ask = button(copy.hintAsk, async () => {
      ask.disabled = true;
      status.textContent = copy.hintAsking;
      try {
        const response = await askAi(term);
        if (chosen !== selection) return;
        const parsed = response ? parseTermHint(response.text) : null;
        if (response && parsed) {
          status.textContent = '';
          renderHints(term, parsed, response.source);
          options.onSource?.(response.source);
          result.querySelector('button')?.focus();
          return;
        }
        status.textContent = copy.hintUnavailable;
      } catch {
        if (chosen === selection) status.textContent = copy.hintUnavailable;
      } finally {
        ask.disabled = false;
      }
    });
    result.append(element('p', undefined, copy.hintCloudNotice), ask);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const term = input.value.trim();
    if (!term) return;
    showTerm(term, true);
    focusResult();
  });

  view.append(element('h1', 'page-title', copy.hintTitle), form, status, result, wordBook);
  renderWordBook();
  return view;
}
