import type { Language } from '../i18n';
import { memoryMessages } from '../i18n/memory';
import { isPracticeDetail, type ConversationMemory } from '../model/memory';
import { button, element } from './dom';
import { confirmDialog } from './overlays';
import './growth.css';

interface GrowthOptions {
  lang: Language;
  memories: readonly ConversationMemory[];
  zone?: HTMLElement;
  edit(id: string, title: string, note: string): Promise<void>;
  remove(id: string): Promise<void>;
}

function field(label: string, value: string, max: number) {
  const container = element('label', 'memory-field', label);
  const input = element('input');
  input.type = 'text';
  input.value = value;
  input.maxLength = max;
  container.append(input);
  return {container, input};
}

export function notePrompt(lang: Language, save: (note: string) => Promise<void>) {
  const t = memoryMessages[lang];
  const box = element('section', 'memory-prompt');
  const note = field(t.note, '', 240);
  function dismiss(restoreFocus: boolean): void {
    const heading = box.parentElement?.querySelector<HTMLElement>(':is(h1, h2):not(.sr-only)');
    box.remove();
    if (!restoreFocus || !heading?.isConnected) return;
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus();
  }
  const done = button(t.addNote, async () => {
    const startedHere = box.contains(document.activeElement);
    done.disabled = true;
    try {
      await save(note.input.value);
      dismiss(startedHere && (box.contains(document.activeElement) || document.activeElement === document.body));
    } finally { done.disabled = false; }
  });
  const actions = element('div', 'button-row');
  actions.append(done, button(t.skip, () => dismiss(box.contains(document.activeElement)), 'button link-button'));
  box.append(note.container, actions);
  return box;
}

export function growthPage({lang, memories, zone, edit, remove}: GrowthOptions): HTMLElement {
  const t = memoryMessages[lang];
  const main = element('main', 'growth-page');
  main.append(element('h1', '', t.title));
  if (zone) main.append(zone);
  const list = element('section', 'memories');
  list.append(element('h2', '', t.moments));
  const shown = memories.filter((memory) => memory.moments.length || memory.note || memory.title);
  if (!shown.length) list.append(element('p', 'quiet', t.empty));
  const dates = new Intl.DateTimeFormat(lang, {year:'numeric', month:'short', day:'numeric'});
  const numbers = new Intl.NumberFormat(lang);
  for (const memory of shown.sort((a,b) => b.startedAt - a.startedAt)) {
    const article = element('article', 'memory');
    const time = element('time', 'quiet', dates.format(memory.startedAt));
    time.dateTime = new Date(memory.startedAt).toISOString();
    const title = element('h3', '', memory.title || (memory.practice ? t.practice : t.meeting));
    const meta = element('p', 'quiet memory-meta', t.duration.replace('{n}', numbers.format(Math.round(memory.durationMs / 60_000))));
    if (memory.practice && memory.title) meta.prepend(element('span', 'memory-practice-label', t.practiceLabel));
    article.append(time, title, meta);
    const moments = element('ul');
    const counts = new Map<string, number>();
    for (const moment of memory.moments) {
      const description = memory.practice && isPracticeDetail(moment.practiceDetail)
        ? t.practiceDetails[moment.practiceDetail]
        : (moment.mode === 'repair' ? t.repairs : t.descriptions)[moment.kind];
      counts.set(description, (counts.get(description) ?? 0) + 1);
    }
    for (const [description, count] of counts) {
      const plural = description === t.descriptions.addressed ? t.addressedMany : t.repeated;
      const label = count === 1 ? description : plural.replace('{description}', description).replace('{n}', numbers.format(count));
      moments.append(element('li', '', label));
    }
    if (moments.childElementCount) article.append(moments);
    if (memory.note) article.append(element('p', 'memory-note', memory.note));
    const controls = element('div', 'button-row');
    const editor = element('div', 'memory-edit');
    editor.hidden = true;
    const open = button(t.edit, () => {
      const ownTitle = field(t.titleLabel, memory.title ?? '', 80);
      const note = field(t.note, memory.note ?? '', 240);
      const close = () => { editor.hidden = true; controls.hidden = false; open.focus(); };
      const actions = element('div', 'button-row');
      actions.append(button(t.save, () => edit(memory.id, ownTitle.input.value, note.input.value)), button(t.cancel, close));
      editor.replaceChildren(ownTitle.container, note.container, actions);
      editor.hidden = false;
      controls.hidden = true;
      ownTitle.input.focus();
    }, 'button link-button');
    const erase = button(t.remove, async () => {
      if (await confirmDialog(main, {title:t.remove, message:t.confirm, confirmLabel:t.remove, cancelLabel:t.cancel}, erase)) await remove(memory.id);
    }, 'button link-button');
    controls.append(open, erase);
    article.append(controls, editor);
    list.append(article);
  }
  main.append(list);
  return main;
}
