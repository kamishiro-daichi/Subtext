import { findTermSpans } from '../dict';
import type { Language } from '../i18n';
import { liveGlance } from '../i18n/live-glance';
import type { MeetingPin } from '../meeting';
import { extractNumbers } from '../rules';
import { element } from './dom';
import type { RowHelp } from './model-help';
import { presentPin, type DisplayRow } from './pin-value';

export interface GlanceCard {
  id: string;
  kind: 'changed' | 'asked' | 'time' | 'date' | 'money' | 'phrase';
  label: string;
  value: string;
  previous?: string;
  language?: Language;
}

function changedValue(pin: MeetingPin, language: Language): string {
  const view = presentPin(pin, language);
  switch (pin.previousSlot) {
    case 'clock': return pin.clockText ?? pin.clock ?? view.when ?? view.what;
    case 'due': return pin.dueText ?? view.when ?? view.what;
    case 'numbers': return pin.numberText ?? view.what;
    case 'who': return pin.who ?? view.what;
    case 'condition': return pin.condition ?? view.what;
    default: return view.what || view.when || pin.evidence;
  }
}

function money(pin: MeetingPin, language: Language): string | undefined {
  const source = pin.numberText && liveGlance[language].currency.test(pin.numberText)
    ? pin.numberText : pin.displayText ?? pin.evidence;
  if (!liveGlance[language].currency.test(source)) return;
  for (const figure of extractNumbers(source, language)) {
    if (liveGlance[language].currency.test(figure.evidence)) return figure.evidence;
    const following = source.slice(figure.index + figure.evidence.length);
    const currency = liveGlance[language].currency.exec(following);
    if (currency && !following.slice(0, currency.index).trim()) return figure.evidence + following.slice(0, currency.index + currency[0].length);
  }
}

export function selectGlanceCards(rows: readonly DisplayRow[], language: Language, uiLanguage: Language,
  now: number, helpFor?: (rowId: string) => RowHelp | undefined, ownName?: string, acknowledged = new Set<string>()): GlanceCard[] {
  const labels = liveGlance[uiLanguage];
  const ranked = [...rows].reverse().map(row => {
    const at = row.kind !== 'words' && row.revisedAt !== undefined ? row.revisedAt : row.at;
    return { row, at };
  }).sort((a, b) => b.at - a.at);
  const cards: (GlanceCard & { priority: number })[] = [];
  for (const { row, at } of ranked) {
    const add = (kind: GlanceCard['kind'], value: string, priority: number, previous?: string, contentLanguage?: Language) =>
      cards.push({ id: row.id, kind, label: labels[kind], value, priority, previous, language: contentLanguage });
    if (row.kind !== 'words') {
      if (row.previous && now - at <= 60_000) {
        add('changed', changedValue(row, language), 0, row.previous);
        continue;
      }
      const addressed = row.kind === 'question_to_me' && !row.uncertain && Boolean(row.who) ||
        row.kind === 'request' && (!row.who || row.who.toLowerCase() === ownName?.toLowerCase());
      if (addressed && row.speaker !== 'me' && !acknowledged.has(row.id)) {
        add('asked', presentPin(row, language).what, 1);
        continue;
      }
      const amount = money(row, language);
      if (row.clockText || row.dueText || amount) {
        if (row.clockText) add('time', row.clockText, 2);
        else if (row.dueText) add('date', row.dueText, 2);
        else if (amount) add('money', amount, 2);
        continue;
      }
    }
    const help = helpFor?.(row.id);
    if (help && help.decision.level >= 2) {
      const phrase = findTermSpans(row.kind === 'words' ? row.text : row.evidence, language)
        .find(({ entry }) => entry.kind === 'phrase');
      if (phrase) {
        const japanese = uiLanguage === 'ja' && phrase.entry.ja;
        add('phrase', japanese || phrase.entry.gloss, 3, undefined, japanese ? 'ja' : language);
      }
    }
  }
  return cards.sort((a, b) => a.priority - b.priority).slice(0, 3);
}

/** Wide characters (CJK, Hangul, full-width forms) take about two columns of a Latin letter. */
const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/u;
const FIGURE_COLUMNS = 14;

/**
 * GlanceCard variants (docs/design/system/project/components/GlanceCard): times, dates and money are
 * figures at t-glance; what is asked of you and phrase meanings are words at t-glance-text. A changed
 * value is a figure unless it is longer than a figure can be, such as a changed condition.
 */
export function glanceType(card: Pick<GlanceCard, 'kind' | 'value'>): 'figure' | 'words' {
  if (card.kind === 'asked' || card.kind === 'phrase') return 'words';
  if (card.kind !== 'changed') return 'figure';
  let columns = 0;
  for (const char of card.value) columns += WIDE.test(char) ? 2 : 1;
  return columns <= FIGURE_COLUMNS ? 'figure' : 'words';
}

export function renderGlanceCard(card: GlanceCard, language: Language): HTMLElement {
  const node = element('div', 'glance-card');
  node.dataset.kind = card.kind;
  node.dataset.id = card.id;
  const value = element('bdi', 'glance-value');
  const clock = /^(\d{1,2}(?::\d{2})?)\s*([ap]\.?m\.?)$/iu.exec(card.value);
  if (clock) {
    value.classList.add('glance-clock');
    value.append(clock[1], element('small', 'glance-unit', '\u00a0' + clock[2]));
  } else value.textContent = card.value;
  value.dataset.type = glanceType(card);
  value.lang = card.language ?? language;
  node.append(element('span', 'glance-label', card.label), value);
  if (card.previous) {
    const was = element('span', 'glance-previous');
    was.lang = language;
    was.append(element('del', '', card.previous));
    node.append(was);
  }
  return node;
}
