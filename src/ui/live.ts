import { glance } from '../i18n/glance';
import { languageNames, type Copy, type Language } from '../i18n';
import type { MeetingPin, MeetingSession, RewindSnapshot, TranscriptLine } from '../meeting';
import { button, element } from './dom';
import type { DisplayRow, WordsRow } from './pin-value';
import { hasLedgerContent, kindLabel, pinValueText, presentPin, renderLedgerHead, renderLedgerRow } from './pin-value';

import { practiceRecapDisclosure } from '../practice/recap-view';
import { practiceRecapMessages } from '../i18n/practice-recap';
import { liveGlance } from '../i18n/live-glance';
import { explanationView } from './live-explanation';
import { renderGlanceCard, selectGlanceCards } from './glance-cards';
import { waterline } from './waterline';
import { keepUnitsTogether } from './units';
import './live-glance.css';
import { markTwinRow, type LineAdvice } from './twin-lines';
import { drawRowHelp, type RowHelp, type RowHelpRewrite } from './model-help';
import { type PartInteraction } from './which-part';
import { renderSpokenRepair, type RepairSlot } from './repair';
import { chooseRepair, repairTarget, type RepairKind } from '../model/repair';
import type { TranslationControl } from './translation';

export { kindLabel, sourceLabel } from './pin-value';

export type LivePartTarget = { rowId: string } | { at: number; text?: string };

type LiveState = 'listening' | 'paused' | 'stopped';

export interface LiveOptions {
  speakerName?: (line: TranscriptLine) => string | undefined;
  ownName?: string;
  container?: HTMLElement;
  translation?: TranslationControl;
  copy: Copy;
  lang: Language;
  conversationLanguage?: Language;
  title: string;
  session: MeetingSession;
  wordRows?: () => readonly WordsRow[];
  demo?: boolean;
  onStop: () => void | Promise<void>;
  onSource: (source: string) => void;
  onTerm?: (term: string, opener: HTMLElement) => void;
  onTogglePause?: () => void;
  onRemove?: (id: string) => void;
  onOriginal?: (id: string) => void;
  onAcknowledge?: (id: string) => void;
  parts?: (target: LivePartTarget) => PartInteraction | undefined;
  onRepairCount?: (kind: RepairKind, confirmed: boolean) => void;
  onRepair?: (target: LivePartTarget, slot: RepairSlot, gotIt: boolean) => void;
  onAsk?: () => void;
  onCloseRewind?: () => void;
  modelHelp?: (target: { rowId: string } | { at: number; text: string; pin?: MeetingPin }) =>
    { help: RowHelp; rewrite?: () => Promise<RowHelpRewrite | null> } | undefined;
  rowAdvice?: (pin: MeetingPin) => LineAdvice;
  rewindAdvice?: (line: { text: string; at: number }) => LineAdvice;
}

function elapsedText(seconds: number): string {
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = seconds % 60;
  const clock = `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  return hours ? `${hours}:${clock}` : clock;
}

export function liveView({
  copy, lang, conversationLanguage = lang, title, session, demo = false, onStop, onSource, onTerm, onTogglePause,
  onRemove, onOriginal, onAcknowledge, parts, onRepair, onRepairCount, onAsk, onCloseRewind, rowAdvice, rewindAdvice, modelHelp, wordRows, translation, speakerName, ownName, container,
}: LiveOptions) {
  const main = container ?? element('main');
  main.replaceChildren();
  main.classList.add('live');
  main.id = 'main-content';
  const header = element('header', 'session');
  header.dataset.state = 'listening';
  const heading = element('h1', 'sr-only', title);
  heading.tabIndex = -1;
  const stateLabel = element('strong', 'session-state', copy.liveListening);
  stateLabel.setAttribute('role', 'status');
  const elapsed = element('time', 'session-time', '00:00');
  elapsed.dateTime = 'PT0S';
  elapsed.setAttribute('aria-label', `${copy.liveElapsed} 00:00`);
  const language = languageNames[conversationLanguage];
  const languageIndicator = element('span', 'session-language sr-only', language);
  header.append(heading, stateLabel, elapsed, languageIndicator);

  const labelsV8 = liveGlance[lang];
  const caption = element('section', 'live-said');
  caption.setAttribute('aria-label', labelsV8.lastLines);
  caption.setAttribute('aria-live', 'off');
  const cards = element('section', 'live-glance');
  cards.setAttribute('aria-label', copy.pins);
  let interim = '';
  function nameFor(line: TranscriptLine): string {
    return speakerName?.(line) || (line.speaker === 'me' ? labelsV8.you : labelsV8.someone);
  }
  function drawSaid(): void {
    const lines = session.recentLines.slice(-2);
    if (interim && lines.at(-1)?.text !== interim) lines.push({ at: Date.now(), text: interim });
    const lastTwo = lines.slice(-2);
    const nodes = lastTwo.map((line) => {
      const row = element('p', 'said-line');
      const words = element('bdi', '', keepUnitsTogether(line.text));
      words.lang = conversationLanguage;
      row.append(element('b', 'said-speaker', nameFor(line)), ' ', words);
      return row;
    });
    caption.replaceChildren(...nodes);
    if (!nodes.length && state === 'listening') caption.append(element('p', 'said-waiting', labelsV8.waiting));
  }

  const questions = element('div', 'row-questions');
  questions.hidden = true;
  const questionRows = element('ol', 'pending-questions');
  const moreQuestions = element('p', 'more-questions');
  moreQuestions.hidden = true;
  questions.append(questionRows, moreQuestions);
  const announced = element('p', 'sr-only');
  announced.setAttribute('aria-live', 'polite');

  const scroller = element('div', 'live-scroller');
  scroller.tabIndex = 0;
  scroller.setAttribute('role', 'region');
  scroller.setAttribute('aria-label', copy.pins);
  const ledger = element('section', 'ledger');
  const ledgerTitle = element('h2', 'sr-only', copy.pins);
  const empty = element('p', 'ledger-empty quiet', copy.waitingForSpeech);
  const columns = renderLedgerHead(copy);
  const rows = element('ol', 'pin-rows');
  ledger.append(ledgerTitle, empty, columns, rows);
  const rewindPanel = element('section', 'rewind-panel');
  rewindPanel.hidden = true;
  const error = element('p', 'status live-error');
  error.setAttribute('role', 'status');
  error.hidden = true;
  const details = element('div', 'live-all');
  details.hidden = true;
  details.id = 'live-all';
  details.append(questions, ledger);
  const urgent = element('div', 'live-urgent');
  scroller.append(error, cards, urgent, rewindPanel, details);
  const everything = button(labelsV8.everything, () => {
    if (showingRewind) void toggleRewind();
    details.hidden = !details.hidden;
    cards.hidden = !details.hidden;
    if (details.hidden) drawUrgentRepair();
    everything.textContent = details.hidden ? labelsV8.everything : labelsV8.back;
    everything.setAttribute('aria-expanded', String(!details.hidden));
    scroller.scrollTop = 0;
    updateUnseen();
  }, 'button link-button everything-said');
  everything.setAttribute('aria-expanded', 'false');
  everything.setAttribute('aria-controls', details.id);

  const actions = element('div', 'actionbar');
  const count = element('p', 'actionbar-count sr-only');
  const countSlot = element('div', 'actionbar-left');
  const controls = element('div', 'actionbar-controls');
  const rewindButton = button(copy.rewind, () => void toggleRewind(), 'button primary rewind-button');
  rewindButton.setAttribute('aria-expanded', 'false');
  const stop = button(glance[lang].liveStop, async () => {
    stop.disabled = true;
    try {
      await onStop();
    } finally {
      stop.disabled = false;
    }
  });
  stop.setAttribute('aria-label', copy.stopSave);
  const pause = button(copy.livePauseAction, () => onTogglePause?.());
  if (onTogglePause) controls.append(pause);
  controls.append(stop);
  const newPins = button('', () => {
    scroller.scrollTop = 0;
    const newest = rows.firstElementChild;
    if (newest instanceof HTMLElement) {
      newest.tabIndex = -1;
      newest.focus({ preventScroll: true });
    }
    unseen = 0;
    updateUnseen();
  }, 'button new-pins');
  newPins.hidden = true;
  countSlot.append(count, everything, newPins);
  actions.append(countSlot, rewindButton, controls);
  main.append(header, caption, waterline(), scroller, actions, announced);

  const rendered = new Map<string, { row: HTMLLIElement; pin: DisplayRow; featured: boolean; listenerVersion: number; help?: RowHelp }>();
  const acknowledged = new Set<string>();
  const knownQuestions = new Set<string>();
  const knownPins = new Set<string>();
  const labels: Record<LiveState, string> = { listening: copy.liveListening, paused: copy.livePaused, stopped: copy.liveStopped };
  const figures = new Intl.NumberFormat(lang);
  let state: LiveState = 'listening';
  let started = session.startedAt;
  let elapsedMs = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let disposed = false;
  let listenerVersion = 0;
  let showingRewind = false;
  let ledgerScroll = 0;
  let unseen = 0;
  let snapshot: RewindSnapshot | undefined;
  let modelSource: RowHelpRewrite['source'] | undefined;
  let cardKey = '';
  const shownChanges = new Map<string, string>();
  let explanationSource: RowHelpRewrite['source'] | undefined;
  let nextExpiry = Infinity;

  function drawCards(now = Date.now()): void {
    const all = [...session.pins, ...(wordRows?.() ?? [])];
    const chosen = selectGlanceCards(all, conversationLanguage, lang, now, (id) => modelHelp?.({ rowId: id })?.help, ownName, acknowledged);
    const key = JSON.stringify(chosen);
    if (cardKey !== key) cards.replaceChildren(...chosen.map((card) => {
      const node = renderGlanceCard(card, conversationLanguage);
      if (card.previous) {
        const change = JSON.stringify([card.previous, card.value]);
        if (shownChanges.get(card.id) !== change) node.classList.add('is-revised');
        shownChanges.set(card.id, change);
      }
      return node;
    }));
    cardKey = key;
    nextExpiry = Infinity;
    for (const row of session.pins) {
      const expiry = (row.revisedAt ?? row.at) + 60_001;
      if (row.previous && expiry > now) nextExpiry = Math.min(nextExpiry, expiry);
    }
  }

  function drawElapsed(): void {
    if (Date.now() >= nextExpiry) drawCards();
    const current = elapsedMs + (state === 'listening' ? Math.max(0, Date.now() - started) : 0);
    const seconds = Math.floor(current / 1_000);
    const label = elapsedText(seconds);
    if (elapsed.textContent !== label) {
      elapsed.textContent = label;
      elapsed.dateTime = `PT${seconds}S`;
      elapsed.setAttribute('aria-label', `${copy.liveElapsed} ${label}`);
    }
  }

  function startClock(): void {
    if (timer === undefined && state === 'listening' && main.isConnected) timer = setInterval(drawElapsed, 250);
  }

  function setCaption(text: string): void {
    interim = !disposed && state === 'listening' ? text.replace(/\s+/gu, ' ').trim() : '';
    drawSaid();
  }

  function setState(next: LiveState, detail?: string): void {
    if (disposed) return;
    if (next !== state) {
      const now = Date.now();
      if (state === 'listening') elapsedMs += Math.max(0, now - started);
      state = next;
      clearInterval(timer);
      timer = undefined;
      if (next === 'listening') {
        started = now;
        startClock();
      }
      setCaption('');
    }
    header.dataset.state = next;
    stateLabel.textContent = detail ?? labels[next];
    pause.textContent = next === 'paused' ? copy.liveResumeAction : copy.livePauseAction;
    pause.disabled = next === 'stopped';
    empty.textContent = next === 'listening' ? copy.waitingForSpeech : copy.liveNoPins;
    drawElapsed();
  }

  function updateUnseen(): void {
    newPins.hidden = details.hidden || showingRewind || unseen === 0;
    count.hidden = !newPins.hidden;
    if (!newPins.hidden) {
      const label = unseen === 1 ? copy.liveNewPin : copy.liveNewPins;
      newPins.textContent = label.replace('{count}', figures.format(unseen));
    }
  }

  function onScroll(): void {
    if (showingRewind || scroller.scrollTop > 1 || !unseen) return;
    unseen = 0;
    updateUnseen();
  }

  scroller.addEventListener('scroll', onScroll);
  document.addEventListener('keydown', onKeyboard);

  function onKeyboard(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing || event.repeat || event.ctrlKey ||
        event.metaKey || event.altKey || !main.isConnected || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape' && showingRewind) {
      event.preventDefault();
      void toggleRewind();
      rewindButton.focus({ preventScroll: true });
      return;
    }
    const target = event.target instanceof Element ? event.target : undefined;
    if (target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    const space = event.key === ' ';
    if ((space && !target?.closest('button, a, summary')) || event.key.toLowerCase() === 'w') {
      event.preventDefault();
      void toggleRewind();
    }
  }

  function currentSource(): string {
    return showingRewind && snapshot ? explanationSource ?? snapshot.source : modelSource ?? session.source;
  }

  function interactionFor(target: LivePartTarget): PartInteraction | undefined {
    const interaction = parts?.(target);
    if (!interaction) return;
    return {
      ...interaction,
      onRepair(slot, gotIt) {
        interaction.onRepair?.(slot, gotIt);
        onRepair?.(target, slot, gotIt);
      },
    };
  }

  let previousRepair: { key: string; node: HTMLElement } | undefined;
  function repairFor(line: TranscriptLine | undefined, part?: RepairSlot): HTMLElement {
    const key = JSON.stringify([listenerVersion, line?.at, line?.text, part?.id]);
    if (previousRepair?.key === key) return previousRepair.node;
    const choice = chooseRepair(part, conversationLanguage, line?.text ?? '', !line?.uncertain);
    onRepairCount?.(choice.kind, false);
    const node = renderSpokenRepair(choice, lang, conversationLanguage, (gotIt) => {
      if (gotIt) onRepairCount?.(choice.kind, true);
      if (line && part) interactionFor(line)?.onRepair?.(part, gotIt);
    }, true);
    previousRepair = { key, node };
    return node;
  }

  function drawUrgentRepair(): void {
    if (showingRewind || !details.hidden) return;
    const line = !session.unheard && session.latest;
    const help = line && modelHelp?.(line)?.help;
    if (line && help && help.decision.requiresRepair) {
      const part = repairTarget(parts?.(line)?.slots ?? [], help.decision.likelyLost);
      const node = repairFor(line, part);
      if (urgent.firstElementChild !== node) urgent.replaceChildren(node);
    } else urgent.replaceChildren();
  }

  function drawRewind(result: RewindSnapshot): void {
    snapshot = result;
    // Walk newest first, retaining recognition boundaries even when one line contains multiple ideas.
    const latest = session.unheard ? [] : [...result.originals].reverse();
    const line = latest.find((item) => {
      if (item.uncertain) return true;
      const model = modelHelp?.(item);
      return model ? model.help.decision.level > 0 : Boolean(rewindAdvice?.(item).reasons.length);
    }) ?? latest[0];
    const pin = line && session.rewindRows(result).find((row) => row.at === line.at && line.text.includes(row.text) && row.pin)?.pin;
    const target = line && { at: line.at, text: line.text, pin };
    const model = target && modelHelp?.(target);
    const help = model?.help;
    explanationSource = undefined;
    const panel = explanationView({
      line, pin, help, lang, language: conversationLanguage, speaker: line ? nameFor(line) : labelsV8.someone,
      seconds: line ? Math.max(0, Math.floor((result.to - line.at) / 1000)) : 0,
      translation, interaction: target && parts?.(target),
      repairFor: (part) => repairFor(line, part),
      onGotIt: () => {
        if (pin?.kind === 'question_to_me' && !pin.uncertain && !acknowledged.has(pin.id)) {
          acknowledged.add(pin.id);
          onAcknowledge?.(pin.id);
          update();
        }
        void toggleRewind();
        rewindButton.focus({ preventScroll: true });
      },
    });
    rewindPanel.replaceChildren(panel);
    onSource(currentSource());
    const plain = panel.querySelector<HTMLElement>('.explanation-meaning');
    if (line && plain && help?.decision.level === 3 && !help.phraseExplained && model?.rewrite) {
      void model.rewrite().then((accepted) => {
        if (!accepted || !panel.isConnected || disposed || (accepted.source === 'in_cloud' && !demo) ||
            !accepted.text.trim() || accepted.text.trim() === line.text.trim()) return;
        explanationSource = accepted.source;
        plain.textContent = accepted.text;
        plain.lang = conversationLanguage;
        const labels = practiceRecapMessages[lang];
        const place = accepted.source === 'on_device' ? labels.deviceSource : labels.cloudSource;
        const badge = element('small', 'explanation-source', place);
        badge.dataset.source = accepted.source;
        plain.after(badge);
        if (accepted.source === 'in_cloud' && accepted.sentText && accepted.sentInstruction) {
          badge.after(practiceRecapDisclosure(lang, accepted.sentText, accepted.sentInstruction));
        }
        onSource(currentSource());
      }).catch(() => {});
    }
  }

  async function toggleRewind(): Promise<void> {
    showingRewind = !showingRewind;
    rewindButton.textContent = showingRewind ? copy.backToLive : copy.rewind;
    rewindButton.setAttribute('aria-expanded', String(showingRewind));
    rewindPanel.hidden = !showingRewind;
    urgent.hidden = showingRewind;
    if (showingRewind) {
      ledgerScroll = scroller.scrollTop;
      details.hidden = true;
      everything.setAttribute('aria-expanded', 'false');
      everything.textContent = labelsV8.everything;
      cards.hidden = false;
      cards.classList.add('during-explanation');
      scroller.scrollTop = 0;
      onAsk?.();
      drawRewind(session.rewind());
      rewindPanel.querySelector<HTMLElement>('.explanation')?.focus({ preventScroll: true });
    } else {
      onCloseRewind?.();
      cards.hidden = false;
      cards.classList.remove('during-explanation');
      drawUrgentRepair();
      scroller.scrollTop = ledgerScroll;
      snapshot = undefined;
      rewindPanel.replaceChildren();
      onSource(currentSource());
    }
    updateUnseen();
  }

  function update(): void {
    if (disposed) return;
    startClock();
    drawSaid();
    drawCards();
    drawUrgentRepair();
    const pins = session.pins.filter((pin) => hasLedgerContent(pin, conversationLanguage, session.originalForPin(pin.id)));
    const away = (showingRewind ? ledgerScroll : scroller.scrollTop) > 1;
    const scrollerTop = away && !showingRewind ? scroller.getBoundingClientRect().top : undefined;
    const anchor = scrollerTop === undefined ? undefined : Array.from(rows.children)
      .find((row) => row.getBoundingClientRect().bottom > scrollerTop);
    const anchorTop = anchor?.getBoundingClientRect().top;
    const pending = pins.filter((pin) => pin.kind === 'question_to_me' && !pin.uncertain && pin.who && !acknowledged.has(pin.id));
    const pendingIds = new Set(pending.map((pin) => pin.id));
    const featured = pending.slice(0, 2);
    const words = (wordRows?.() ?? []).filter((row) => hasLedgerContent(row, conversationLanguage));
    const ordinary = [...pins, ...words].reverse().filter((pin) => !pendingIds.has(pin.id)).sort((a, b) => b.at - a.at);
    const visible = new Set([...featured, ...ordinary].map((pin) => pin.id));
    const arrivals = pins.filter((pin) => !knownPins.has(pin.id));
    for (const pin of arrivals) knownPins.add(pin.id);

    for (const pin of pending) {
      if (knownQuestions.has(pin.id)) continue;
      knownQuestions.add(pin.id);
      navigator.vibrate?.(200);
    }

    for (const [id, entry] of rendered) {
      if (!visible.has(id)) {
        rendered.delete(id);
        entry.row.remove();
      }
    }
    renderRows(questionRows, featured, true);
    renderRows(rows, ordinary, false);
    questions.hidden = !featured.length;
    moreQuestions.hidden = pending.length <= featured.length;
    moreQuestions.textContent = copy.liveMoreQuestions.replace('{count}', figures.format(pending.length - featured.length));

    if (arrivals.length) {
      announced.textContent = arrivals.map((pin) =>
        kindLabel(copy, pin.kind) + '. ' + pinValueText(presentPin(pin, conversationLanguage), copy, lang)).join(' ');
    }
    empty.hidden = Boolean(pins.length || words.length);
    columns.hidden = !ordinary.length;
    count.textContent = (pins.length === 1 ? copy.livePinCount : copy.livePinsCount).replace('{count}', figures.format(pins.length));
    if (away) {
      unseen += arrivals.length;
      if (anchor?.isConnected && anchorTop !== undefined) scroller.scrollTop += anchor.getBoundingClientRect().top - anchorTop;
    } else {
      unseen = 0;
    }
    updateUnseen();
    onSource(currentSource());
  }

  function renderRows(list: HTMLOListElement, pins: readonly DisplayRow[], featured: boolean): void {
    let cursor = list.firstElementChild;
    for (const pin of pins) {
      let entry = rendered.get(pin.id);
      if (entry?.pin !== pin || entry.featured !== featured || entry.listenerVersion !== listenerVersion) {
        const original = session.originalForPin(pin.id);
        const draft = renderLedgerRow(pin, { copy, lang, conversationLanguage, original, includeChangedAt: true, onTerm, translation,
          onOriginal: () => onOriginal?.(pin.id), parts: interactionFor({ rowId: pin.id }),
          onRemove: pin.kind !== 'words' && onRemove ? (() => {
            onRemove(pin.id);
            rewindButton.focus({ preventScroll: true });
          }) : undefined,
        });
        draft.dataset.pinId = pin.id;
        const disclosure = draft.querySelector<HTMLDetailsElement>('.row-disclosure');
        if (featured) {
          draft.classList.add('row-you', 'on-ink');
          const when = draft.querySelector('.row-when');
          if (when?.childNodes.length) {
            const questionWhen = element('span', 'question-when');
            questionWhen.lang = conversationLanguage;
            questionWhen.append(...when.childNodes);
            draft.querySelector('.row-what')?.append(' ', questionWhen);
          }
          when?.remove();
          const gotIt = button(copy.liveGotIt, () => {
            acknowledged.add(pin.id);
            onAcknowledge?.(pin.id);
            update();
            const row = rendered.get(pin.id)?.row;
            if (row) {
              row.tabIndex = -1;
              row.focus({ preventScroll: true });
            }
          }, 'button question-ack');
          const panel = draft.querySelector('.row-original-panel');
          draft.append(gotIt);
          if (panel) draft.append(panel);
        }

        if (entry) {
          const restoreFocus = entry.row.contains(document.activeElement);
          if (disclosure) {
            disclosure.open = entry.row.querySelector<HTMLDetailsElement>('.row-disclosure')?.open ?? false;
            const panel = draft.querySelector<HTMLElement>('.row-original-panel');
            if (panel) panel.hidden = !disclosure.open;
          }
          const revised = pin.kind !== 'words' && entry.pin.kind !== 'words' && pin.revisedAt !== undefined && entry.pin.revisedAt !== pin.revisedAt;
          entry.row.className = draft.className;
          entry.row.classList.toggle('is-revised', revised);
          entry.row.replaceChildren(...draft.childNodes);
          if (restoreFocus) entry.row.querySelector<HTMLElement>('summary, button')?.focus({ preventScroll: true });
          entry = { row: entry.row, pin, featured, listenerVersion };
        } else {
          draft.classList.add('is-new');
          entry = { row: draft, pin, featured, listenerVersion };
        }
        rendered.set(pin.id, entry);
      }
      const model = modelHelp?.({ rowId: pin.id });
      if (model && entry.help !== model.help) {
        entry.help = model.help;
        drawRowHelp(entry.row, model.help, { copy, lang, originalLanguage: conversationLanguage, rewrite: model.rewrite,
          onRepair: interactionFor({ rowId: pin.id })?.onRepair, previous: pin.kind === 'words' ? undefined : pin.previous,
          onSource: (source) => {
            modelSource = source;
            onSource(currentSource());
          } });
      } else if (!model && rowAdvice && pin.kind !== 'words') markTwinRow(entry.row, rowAdvice(pin), lang);
      if (entry.row !== cursor) list.insertBefore(entry.row, cursor);
      cursor = entry.row.nextElementSibling;
    }
  }

  return {
    main,
    update,
    setCaption,
    setState,
    refreshListener() {
      listenerVersion++;
      modelSource = undefined;
      update();
      if (!showingRewind || !snapshot) return;
      drawRewind(snapshot);
    },
    dispose() {
      setState('stopped');
      disposed = true;
      previousRepair = undefined;
      clearInterval(timer);
      scroller.removeEventListener('scroll', onScroll);
      document.removeEventListener('keydown', onKeyboard);
    },
    setError(message: string) {
      error.textContent = message;
      error.hidden = !message;
    },
  };
}
