import { lookupTerm } from '../dict';
import { repairCopy } from '../i18n/repair';
import { memoMessages } from '../i18n/memo';
import { memoryMessages } from '../i18n/memory';
import type { MeetingPin } from '../meeting';
import { lineStakes, type Stakes } from '../model/help';
import type { MomentKind } from '../model/memory';
import { oneToConfirm, wentByFast } from '../model/moments';
import { readbackLine } from '../model/readback';
import { topicIndex } from '../model/topics';
import type { Language } from '../rules';
import type { MeetingRecord } from '../store';
import { button, element } from './dom';
import { amountIn, presentPin } from './pin-value';
import { keepUnitsTogether } from './units';
import './conversation-memo.css';

interface MemoOptions {
  lang: Language;
  record: MeetingRecord;
  ownName: string;
  asks: number;
  handled?: readonly MomentKind[];
  onKeep(): Promise<void>;
  onDelete(): void;
  phraseSpeakers?: ReadonlyMap<string, string>;
  checkYourself?: { label: string; run(): void };
  /** Where AI ran in this conversation; omitted when the caller cannot tell. */
  ai?: AiUse;
}

export interface AiUse {
  onDevice: number;
  cloud: number;
  /**
   * Whether any AI route could run during the conversation. A promise is filled in when it settles,
   * so the memo never waits on the model to answer.
   */
  available: boolean | Promise<boolean>;
}

/**
 * How it ran: the hybrid split made visible after every conversation. It describes the app, never the
 * person (no counts of help, misses or asks here), and states where the words went.
 */
export function aiUseLines(use: AiUse & { available: boolean }, mode: MeetingRecord['mode'], lang: Language): string[] {
  const t = memoMessages[lang];
  const total = use.onDevice + use.cloud;
  const ai = total === 0 ? (use.available ? t.aiNone : t.aiOff)
    : use.cloud === 0 ? (total === 1 ? t.aiDeviceOne : t.aiDevice.replace('{n}', String(total)))
      : t.aiMixed.replace('{n}', String(total)).replace('{d}', String(use.onDevice)).replace('{c}', String(use.cloud));
  // Other people's words never reach the cloud (AGENTS rule 1); only a fictional demo can use it (rule 5a).
  const words = use.cloud > 0 && mode === 'demo' ? t.fictionCloud : t.stayed;
  return [ai, words];
}
interface Entry {
  label: string;
  value: string;
  note?: string;
  first?: string;
  prominent?: boolean;
  pinId?: string;
  at?: number;
  stakes?: Stakes;
  fast?: boolean;
  /** A rule-built line in the conversation language that the user can say back (docs/MEMORY.md section 2). */
  readback?: string;
  /** Topic segment (docs/MEMORY.md section 5); phrases without a time come last. */
  topic?: number;
}

const KEY_KINDS = new Set(['request', 'deadline', 'number', 'condition', 'correction', 'question_to_me']);

function entryFor(pin: MeetingPin, spoken: Language, lang: Language, ownName: string): Entry | undefined {
  const t = memoMessages[lang];
  const view = presentPin(pin, spoken);
  const assignee = pin.kind === 'name' ? pin.who : view.who;
  const label = assignee && assignee.toLocaleLowerCase() === ownName.toLocaleLowerCase() ? t.you : assignee;
  if (pin.previous && pin.previousSlot) {
    const slot = pin.previousSlot;
    const value = slot === 'clock' ? pin.clockText ?? pin.clock : slot === 'due' ? view.when :
      slot === 'numbers' ? pin.numberText ?? pin.numbers?.join(', ') : pin[slot];
    if (value) return {
      label: slot === 'clock' ? t.time : slot === 'due' ? t.date : t.change,
      value, first: pin.firstSaid ?? view.previous, prominent: true,
      note: view.what && !view.what.includes(value) ? [label, view.what].filter(Boolean).join(' · ') : undefined,
    };
  }
  if (pin.kind === 'request' || pin.kind === 'question_to_me') {
    const who = label ?? (pin.kind === 'question_to_me' ? pin.uncertain ? t.question : t.you : t.request);
    return { label: who, value: view.what, note: view.inlineWhen ? undefined : view.when };
  }
  const money = amountIn(pin.displayText ?? pin.evidence, spoken);
  if (money) return { label: t.money, value: money, note: view.what, prominent: true };
  if (view.when) return {
    label: pin.clock ? t.time : t.date, value: view.when,
    note: view.inlineWhen ? undefined : view.what || undefined, prominent: true,
  };
  const commitment = pin.kind === 'name' ? pin.what : undefined;
  if (commitment && label) return { label, value: commitment };
  if (pin.kind === 'condition') return { label: label ?? t.condition, value: view.what || pin.condition || pin.evidence };
  if (pin.kind === 'number' && view.what && /\p{L}/u.test(view.what)) return { label: t.number, value: view.what };
  // A person's name alone is not an agreement.
  return undefined;
}

export function conversationMemo({ lang, record, ownName, asks, handled = [], onKeep, onDelete, checkYourself, phraseSpeakers, ai }: MemoOptions): HTMLElement {
  const t = memoMessages[lang];
  const main = element('main', 'conversation-memo');
  const heading = element('header', 'memo-header');
  const minutes = Math.floor((record.endedAt - record.startedAt) / 60_000);
  heading.append(element('h1', '', record.title || t.title), element('p', '', minutes < 1 ? t.brief :
    minutes === 1 ? t.oneMinute : t.minutes.replace('{n}', String(minutes))));
  const list = element('dl', 'memo-entries');
  const phrases = [...new Set(record.words)].flatMap(term => {
    const entry = lookupTerm(term, record.language);
    return entry?.kind === 'phrase' ? [entry] : [];
  });
  const wording = (text: string) => text.normalize('NFKC').toLowerCase().replaceAll('’', "'")
    .replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '').replace(/\s+/gu, ' ');
  const wholePhrases = new Set(phrases.map(entry => wording(entry.term)));
  // "Went by fast" describes the moment, never the person (docs/MEMORY.md section 3, AGENTS rule 19).
  const predicted = new Set(record.listening?.missed.map(({ id }) => id) ?? []);
  const keyTimes = record.pins.filter(pin => KEY_KINDS.has(pin.kind)).map(pin => pin.at);
  const topics = topicIndex(record.pins, record.language);
  const topicOf = new Map(record.pins.map((pin, index) => [pin.id, topics[index]]));
  const entries: Entry[] = record.pins.flatMap((pin): Entry[] => {
    // A complete formula can contain “if” without setting a condition on any plan.
    if (pin.kind === 'condition' && wholePhrases.has(wording(pin.evidence))) return [];
    const entry = entryFor(pin, record.language, lang, ownName);
    if (!entry) return [];
    const crowded = KEY_KINDS.has(pin.kind) && wentByFast({ at: pin.at, pressesAt: [], otherKeyPinsAt: keyTimes }) === 'crowded';
    return [{ ...entry, pinId: pin.id, at: pin.at, topic: topicOf.get(pin.id), stakes: lineStakes([pin], ownName),
      fast: predicted.has(pin.id) || crowded, readback: readbackLine(pin, record.language) }];
  });
  const confirmId = oneToConfirm(entries.filter(entry => entry.pinId && entry.readback)
    .map(entry => ({ id: entry.pinId!, at: entry.at ?? 0, stakes: entry.stakes ?? 0.3, fast: entry.fast ? 'overflow' as const : undefined })));
  const rank = (entry: Entry) => entry.first ? 0 : entry.prominent ? 1 : 2;
  const lastTopic = Math.max(0, ...topics);
  entries.sort((a, b) => (a.topic ?? 0) - (b.topic ?? 0) || rank(a) - rank(b));
  const clock = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' });
  let shownTopic: number | undefined;
  for (const entry of phrases) {
    entries.push({
      label: record.mode === 'demo' && phraseSpeakers?.get(entry.id) || t.phrase, value: t.gloss.replace('{meaning}', lang === 'ja' ? entry.ja ?? entry.gloss : entry.gloss),
      note: lang === 'ja' ? '「' + entry.term + '」' : '“' + entry.term + '”',
    });
  }
  for (const { label, value, first, note, prominent, fast, pinId, readback, topic, at } of entries) {
    if (lastTopic > 0 && topic !== undefined && topic !== shownTopic && at !== undefined) {
      // A topic heading only when the conversation had more than one topic.
      list.append(element('div', 'memo-topic', clock.format(at)));
      shownTopic = topic;
    }
    const row = element('div', 'memo-entry');
    const body = element('dd');
    // What people said keeps the conversation language (WCAG 3.1.2), so it is read and set in its own script.
    const said = <T extends HTMLElement>(node: T): T => { node.lang = record.language; return node; };
    const current = element(first ? 'mark' : 'strong', prominent ? 'memo-value' : '', keepUnitsTogether(value));
    body.append(pinId ? said(current) : current);
    if (first) {
      const was = element('p', 'memo-first');
      was.append(t.first + ' ', said(element('s', '', keepUnitsTogether(first))));
      body.append(was);
    }
    if (note && note !== value) body.append(said(element('p', 'memo-note', keepUnitsTogether(note))));
    if (fast) body.append(element('p', 'memo-fast', t.fast));
    if (readback && pinId === confirmId) {
      const confirm = element('p', 'memo-confirm');
      confirm.lang = record.language;
      confirm.append(element('span', '', t.confirm), element('q', '', keepUnitsTogether(readback)));
      body.append(confirm);
    }
    row.append(element('dt', '', label), body);
    list.append(row);
  }
  const win = element('p', 'memo-win');
  if (handled[0]) win.append(element('strong', '', memoryMessages[lang].descriptions[handled[0]]));
  else if (Object.values(record.repairCounts ?? {}).some(count => count.confirmed > 0)) {
    win.append(element('strong', '', repairCopy[lang].caught));
  }
  win.append(element('span', '', asks === 0 ? t.noAsks : asks === 1 ? t.once : asks === 2 ? t.twice : t.asks.replace('{n}', String(asks))));
  const actions = element('div', 'memo-actions');
  const error = element('p', 'memo-error');
  error.setAttribute('role', 'alert');
  const remove = button(t.remove, onDelete);
  const keep = button(t.keep, async () => {
    if (keep.disabled) return;
    keep.disabled = remove.disabled = true;
    if (check) check.disabled = true;
    try {
      await onKeep();
    } catch {
      error.textContent = t.saveFailed;
      keep.disabled = remove.disabled = false;
      if (check) check.disabled = false;
      keep.focus();
    }
  }, 'button memo-keep');
  actions.append(keep, remove);
  const check = checkYourself && button(checkYourself.label, checkYourself.run, 'button link-button memo-check');
  const ran = ai && element('section', 'memo-ran');
  if (ran && ai) {
    const aiLine = element('p', '');
    const wordsLine = element('p', '');
    ran.append(element('h2', '', t.ranTitle), aiLine, wordsLine);
    const fill = (available: boolean) => {
      [aiLine.textContent, wordsLine.textContent] = aiUseLines({ ...ai, available }, record.mode, lang);
      aiLine.hidden = false;
    };
    if (typeof ai.available === 'boolean' || ai.onDevice + ai.cloud > 0) fill(ai.available !== false);
    else {
      // Where the words went is known now; whether AI could run waits for the device check.
      wordsLine.textContent = aiUseLines({ ...ai, available: true }, record.mode, lang)[1] ?? '';
      aiLine.hidden = true;
      void ai.available.then(fill, () => fill(false));
    }
  }
  main.append(heading, list.children.length ? list : element('p', 'memo-empty', t.empty), win, ...(ran ? [ran] : []), error, actions);
  if (check) main.append(check);
  return main;
}
