import { glance } from '../i18n/glance';
import { languageNames, type Copy, type Language } from '../i18n';
import { consolidateSavedPins } from '../rules';
import type { MeetingRecord, RecordUpdate } from '../store';
import type { TranslationControl } from './translation';
import { plainRestatement } from '../model/restatement';
import { button, element } from './dom';
import { appendPinValue, pinValueText, presentPin, sourceLabel } from './pin-value';

import { recordWords, type RecordReason } from '../twin/record';
import { lookupTermById } from '../dict';
import { helpMessages } from '../i18n/help';
import { twinLedger } from '../i18n/twin-ledger';
import { twinMessages } from '../i18n/twin';

function reasonText(reason: RecordReason, lang: Language): string {
  if (reason.kind === 'slot') {
    const label = helpMessages[lang][reason.slot];
    const term = reason.termId && lookupTermById(reason.termId)?.entry.term;
    return term ? label + term : label.replace(/[:：]\s*$/u, '');
  }
  return reason.kind === 'feature' ? twinMessages[lang].reasonWords[reason.feature]
    : twinLedger[lang].word + (lookupTermById(reason.termId)?.entry.term ?? '');
}

type RecordPin = MeetingRecord['pins'][number];
type Group = 'forYou' | 'requests' | 'conditions' | 'numbers' | 'newWords';
type PinGroup = Exclude<Group, 'newWords'>;

const groups: readonly Group[] = ['forYou', 'requests', 'conditions', 'numbers', 'newWords'];
const pinGroups: Record<RecordPin['kind'], PinGroup> = {
  question_to_me: 'forYou',
  request: 'requests',
  deadline: 'requests',
  name: 'requests',
  correction: 'requests',
  condition: 'conditions',
  number: 'numbers',
};

interface RecordActions {
  translation?(language: Language): TranslationControl;
  select(id: string): void;
  copy(id: string): void;
  delete(id: string, opener: HTMLButtonElement): void;
  update(id: string, update: RecordUpdate): Promise<MeetingRecord | undefined>;
  term(term: string, language: Language, opener: HTMLButtonElement): void;
}

type SaveDetails = (update: RecordUpdate) => Promise<MeetingRecord>;

function formats(lang: Language) {
  const locale = lang === 'en' ? 'en-GB' : 'ja-JP';
  return {
    day: new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }),
    date: new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
    time: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  };
}

type DateFormats = ReturnType<typeof formats>;

function timeStamp(at: number, text: string): HTMLTimeElement {
  const node = element('time', undefined, text);
  node.dateTime = new Date(at).toISOString();
  return node;
}

function timeline(record: MeetingRecord, { date, time }: DateFormats) {
  const sameDay = new Date(record.startedAt).toDateString() === new Date(record.endedAt).toDateString();
  const startDate = date.format(record.startedAt);
  const startTime = time.format(record.startedAt);
  const endTime = time.format(record.endedAt);
  return { startDate, startTime, endTime: sameDay ? endTime : date.format(record.endedAt) + ' ' + endTime };
}

function recordTitle(record: MeetingRecord, dates: DateFormats): string {
  const { startDate, startTime } = timeline(record, dates);
  return record.title?.trim() || startDate + ' ' + startTime;
}

function range(record: MeetingRecord, dates: DateFormats): HTMLElement {
  const { startTime, endTime } = timeline(record, dates);
  const elementRange = element('span', 'record-time');
  elementRange.append(timeStamp(record.startedAt, startTime), '–', timeStamp(record.endedAt, endTime));
  return elementRange;
}

function displayedSource(pin: RecordPin, copy: Copy): string {
  return pin.inferenceSource ? `${copy.aiAdjusted} (${sourceLabel(copy, pin.inferenceSource)})` : '';
}

function groupPins(pins: readonly RecordPin[], group: PinGroup): RecordPin[] {
  return pins.filter((pin) => pinGroups[pin.kind] === group);
}

function openLabel(record: MeetingRecord, pins: readonly RecordPin[], copy: Copy): string {
  const tasks = groupPins(pins, 'forYou');
  if (!tasks.length) return '';
  const checked = new Set(record.checkedPinIds);
  const count = tasks.filter((pin) => !checked.has(pin.id)).length;
  return count ? copy.recordOpenCount.replace('{count}', String(count)) : copy.recordAllDone;
}

export function recordText(record: MeetingRecord, copy: Copy, lang: Language): string {
  const dates = formats(lang);
  const { startDate, startTime, endTime } = timeline(record, dates);
  const lines = [recordTitle(record, dates), `${startDate} ${startTime}–${endTime} (${languageNames[record.language]})`];
  const pins = consolidateSavedPins(record.pins, record.language);
  const checked = new Set(record.checkedPinIds);
  for (const group of groups) {
    const values = group === 'newWords'
      ? record.words
      : groupPins(pins, group).map((pin) => [
        group === 'forYou' ? checked.has(pin.id) ? '[x]' : '[ ]' : '',
        pinValueText(presentPin(pin, record.language), copy, lang),
        displayedSource(pin, copy),
      ].filter(Boolean).join(' '));
    lines.push('', copy[group], ...values.map((value) => `• ${value}`));
  }
  if (record.listening) {
    lines.push('', twinLedger[lang].recordMissed);
    for (const { id, reasons } of record.listening.missed) {
      const pin = pins.find((item) => item.id === id);
      if (pin) lines.push('• ' + pinValueText(presentPin(pin, record.language), copy, lang) +
        ' (' + reasons.map((reason) => reasonText(reason, lang)).join(', ') + ')');
    }
    lines.push('', twinLedger[lang].words, ...recordWords(record.listening).map((term) => '• ' + term));
  }
  return lines.join('\n');
}

function checklistItem(content: HTMLElement, pin: RecordPin, checked: boolean, save: SaveDetails): HTMLLabelElement {
  const label = element('label', 'record-todo');
  const checkbox = element('input');
  checkbox.type = 'checkbox';
  checkbox.checked = checked;
  checkbox.addEventListener('change', async () => {
    const wanted = checkbox.checked;
    const saved = await save({ pinId: pin.id, checked: wanted });
    if (checkbox.checked === wanted) checkbox.checked = saved.checkedPinIds?.includes(pin.id) ?? false;
  });
  label.append(checkbox, content);
  return label;
}

function renderGroups(
  record: MeetingRecord, pins: readonly RecordPin[], copy: Copy, lang: Language,
  onTerm: RecordActions['term'], save: SaveDetails, translation?: TranslationControl,
): HTMLElement {
  const list = element('dl', 'record-groups');
  const checked = new Set(record.checkedPinIds);
  for (const group of groups) {
    const wrapper = element('div', 'record-group');
    const value = element('dd');
    const items = element('ul', group === 'newWords' ? 'record-lines record-words' : 'record-lines');
    if (group === 'newWords') {
      for (const word of record.words) {
        const item = element('li');
        const term = button(word, () => onTerm(word, record.language, term), 'term term-link');
        item.append(term);
        items.append(item);
      }
    } else {
      for (const pin of groupPins(pins, group)) {
        const row = element('li', `record-pin record-pin-${pin.kind}`);
        const content = group === 'forYou' ? element('span', 'record-pin-text') : row;
        const details = presentPin(pin, record.language);
        if (group === 'forYou' && details.what) details.who = undefined;
        appendPinValue(content, details, copy, lang, { language: record.language, includeChangedAt: false });
        const source = displayedSource(pin, copy);
        if (source) content.append(' ', element('span', 'source-badge', source));
        const date = content.querySelector('.row-date');
        if (date) content.append(date);
        if (group === 'forYou') row.append(checklistItem(content, pin, checked.has(pin.id), save));
        if (translation) row.append(translation(pin.evidence, plainRestatement(pin.evidence, [pin], record.language, pin)));
        items.append(row);
      }
    }
    if (items.childElementCount) value.append(items);
    else value.append(element('span', 'record-empty-group', '—'));
    wrapper.append(element('dt', undefined, copy[group]), value);
    list.append(wrapper);
  }
  if (record.listening) {
    const missed = element('ul', 'record-lines');
    for (const { id, reasons } of record.listening.missed) {
      const pin = pins.find((item) => item.id === id);
      if (!pin) continue;
      const row = element('li', 'record-pin');
      appendPinValue(row, presentPin(pin, record.language), copy, lang, {language: record.language});
      row.append(element('small', 'row-reason', reasons.map((reason) => reasonText(reason, lang)).join(', ')));
      if (translation) row.append(translation(pin.evidence, plainRestatement(pin.evidence, [pin], record.language, pin)));
      missed.append(row);
    }
    const words = element('ul', 'record-lines record-words');
    for (const term of recordWords(record.listening)) {
      const row = element('li');
      const open = button(term, () => onTerm(term, record.language, open), 'term term-link');
      row.append(open);
      words.append(row);
    }
    for (const [title, entries] of [[twinLedger[lang].recordMissed, missed], [twinLedger[lang].words, words]] as const) {
      const block = element('div', 'record-group');
      const body = element('dd');
      body.append(entries.childElementCount ? entries : element('span', 'record-empty-group', '—'));
      block.append(element('dt', undefined, title), body);
      list.append(block);
    }
  }
  return list;
}

function spokenWords(record: MeetingRecord, pins: readonly RecordPin[], copy: Copy, dates: DateFormats) {
  const excerpts = new Map<string, { at: number; text: string }>();
  if (!record.transcript?.length) {
    for (const pin of pins) {
      for (const text of presentPin(pin, record.language).originals) {
        excerpts.set(`${pin.at}:${text}`, { at: pin.at, text });
      }
    }
  }
  const entries = record.transcript?.length ? record.transcript : [...excerpts.values()];
  if (!entries.length) return undefined;

  const panel = element('section', 'record-transcript');
  panel.id = 'record-speech-panel';
  panel.hidden = true;
  const heading = element('h3', undefined, record.transcript?.length ? copy.originalWords : copy.recordPinExcerpts);
  panel.setAttribute('aria-label', heading.textContent ?? '');
  const list = element('ul', 'record-lines');
  for (const { at, text } of entries) {
    const row = element('li');
    const words = element('span', undefined, text);
    words.lang = record.language;
    row.append(timeStamp(at, dates.time.format(at)), ' ', words);
    list.append(row);
  }
  panel.append(heading, list);
  const toggle = button(copy.recordShowSpeech, () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-pressed', String(!panel.hidden));
  });
  toggle.setAttribute('aria-pressed', 'false');
  toggle.setAttribute('aria-controls', panel.id);
  return { panel, toggle };
}

export function recordsView(
  copy: Copy,
  lang: Language,
  records: readonly MeetingRecord[],
  selectedId: string | null,
  actions: RecordActions,
): HTMLElement {
  const view = element('main', 'records-view');
  const selected = records.find((record) => record.id === selectedId) ?? records[0];
  view.append(element('h1', selected ? 'sr-only' : 'page-title', copy.records));
  const about = element('details', 'more record-about');
  about.append(element('summary', '', glance[lang].how), element('p', '', copy.startPrivacy));
  if (!selected) {
    view.append(element('p', 'records-empty', copy.emptyRecords));
    view.append(about);
    return view;
  }

  const dates = formats(lang);
  const pins = consolidateSavedPins(selected.pins, selected.language);
  const layout = element('div', 'records-layout');
  const history = element('nav', 'record-list');
  history.setAttribute('aria-label', copy.recordHistory);
  const today = new Date().toDateString();
  let pending: Promise<MeetingRecord | undefined> | undefined;
  function afterUpdate(action: () => void) {
    return pending ? pending.then(action) : action();
  }
  let currentDay = '';
  let selectedHistory: { title: HTMLElement; count: HTMLElement } | undefined;
  for (const record of records) {
    const day = new Date(record.startedAt).toDateString();
    if (day !== currentDay) {
      history.append(element('h2', 'record-history-title', day === today ? copy.recordToday : dates.day.format(record.startedAt)));
      currentDay = day;
    }
    const row = button('', () => afterUpdate(() => actions.select(record.id)), 'record-list-row');
    const title = element('strong', 'record-list-title', recordTitle(record, dates));
    const recordPins = record === selected ? pins : consolidateSavedPins(record.pins, record.language);
    const count = element('span', 'record-open-count', openLabel(record, recordPins, copy));
    row.append(title, count, range(record, dates));
    if (record.id === selected.id) {
      row.setAttribute('aria-current', 'true');
      selectedHistory = { title, count };
    }
    history.append(row);
  }

  const detail = element('section', 'record-detail');
  const header = element('header', 'record-detail-header');
  const heading = element('h2', 'sr-only', recordTitle(selected, dates));
  heading.id = 'record-detail-heading';
  detail.setAttribute('aria-labelledby', heading.id);
  const form = element('form', 'record-title-form');
  const title = element('input', 'record-title');
  title.type = 'text';
  title.id = 'record-title';
  title.autocomplete = 'off';
  title.value = recordTitle(selected, dates);
  const label = element('label', 'sr-only', copy.recordTitle);
  label.htmlFor = title.id;
  form.append(label, title);

  let current = selected;
  const save: SaveDetails = async (update) => {
    const write = actions.update(current.id, update);
    pending = write;
    const saved = await write;
    if (pending === write) pending = undefined;
    if (saved) {
      current = saved;
      const name = recordTitle(current, dates);
      heading.textContent = name;
      if (selectedHistory) {
        selectedHistory.title.textContent = name;
        selectedHistory.count.textContent = openLabel(current, pins, copy);
      }
    }
    return current;
  };

  let titleVersion = 0;
  let pendingTitle: string | undefined;
  async function saveTitle() {
    const name = title.value.trim();
    if (name === pendingTitle || (pendingTitle === undefined && name === recordTitle(current, dates))) return;
    const version = ++titleVersion;
    pendingTitle = name;
    const saved = await save({ title: name });
    if (version !== titleVersion) return;
    pendingTitle = undefined;
    if (title.value.trim() === name) title.value = recordTitle(saved, dates);
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void saveTitle();
  });
  title.addEventListener('change', () => { void saveTitle(); });
  title.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') title.value = recordTitle(current, dates);
  });

  const meta = element('p', 'record-meta');
  const { startDate } = timeline(selected, dates);
  meta.append(
    timeStamp(selected.startedAt, startDate),
    range(selected, dates),
    element('span', undefined, languageNames[selected.language]),
    element('span', undefined, pins.length === 1 ? copy.recordOnePin : copy.recordPinCount.replace('{count}', String(pins.length))),
  );
  header.append(heading, form, meta);
  detail.append(header, renderGroups(selected, pins, copy, lang, actions.term, save, actions.translation?.(selected.language)));
  const tools = element('div', 'record-tools');
  const speech = spokenWords(selected, pins, copy, dates);
  tools.append(button(copy.recordCopy, () => afterUpdate(() => actions.copy(selected.id)), 'button button-dark'));
  if (speech) tools.append(speech.toggle);
  const remove = button(copy.recordDelete, () => afterUpdate(() => actions.delete(selected.id, remove)), 'link-button');
  tools.append(remove);
  detail.append(tools);
  if (speech) detail.append(speech.panel);
  layout.append(history, detail);
  view.append(layout);
  view.append(about);
  return view;
}
