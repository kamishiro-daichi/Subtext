import { practiceName } from './voices';
import { twinMessages } from '../i18n/twin';
import { checkpointReason, diagnosticDimensions, formatPracticeFacts, type PracticeAnswer } from './feedback';
import type { Copy, Language } from '../i18n';
import { missedItem } from './missed-item';
import { glance } from '../i18n/glance';
import { findTerms } from '../dict';
import { momentKind, type MomentKind } from '../model/memory';
import type { MeetingRecord } from '../store';
import { liveView, type LivePartTarget } from '../ui/live';
import { conversationMemo } from '../ui/conversation-memo';
import { helpMessages } from '../i18n/help';
import { keepUnitsTogether } from '../ui/units';
import type { TranslationControl } from '../ui/translation';
import { memoryMessages } from '../i18n/memory';
import { practiceMessages } from '../i18n/practice';
import type { Dimension, Slot, SlotKind } from '../model/loads';
import { MeetingSession, type MeetingPin } from '../meeting';
import { speechAvailability } from '../speech';
import { button, element } from '../ui/dom';
import { hasLedgerContent, renderLedgerHead, renderLedgerRow, type DisplayRow, type WordsRow } from '../ui/pin-value';
import type { PartInteraction } from '../ui/which-part';
import type { RepairSlot } from '../ui/repair';
import { openAnswerWindow, type AnswerWindowOptions } from './microphone';
import { quizView } from './quiz';
import { drawRowHelp, hasWordsRow, type RowHelpRewrite } from '../ui/model-help';
import { practiceRoom } from './room';
import { practiceFinalRound, practiceScenarioOrder, practiceScripts, practiceSource, type PracticeQuestion, type PracticeRound, type PracticeScenario } from './script';
import { createPracticeSession, diagnosticSlot, type CapturedLine, type PlayedLine, type Playback, type PlayPractice, type PracticeFeature, type PracticePersona, type PracticeTwin } from './session';
import './practice.css';

export interface PracticeOptions {
  translation?: TranslationControl;
  onGrowth?: () => void;
  onLinePrediction?(line: CapturedLine, startedAt: number, ledger: boolean): void;
  onSuccess?(kind: 'addressed' | 'checkpoint', line: CapturedLine, captioned: boolean, target?: Slot): void;
  onKeep?(record: MeetingRecord): Promise<void>;
  learning?: () => boolean;
  onPracticeEnd?(): HTMLElement | undefined;
  copy: Copy;
  lang: Language;
  name?: string;
  onNameChange?: (name: string) => void;
  firstLearningNotice?: boolean;
  onLearningNotice?: () => void;
  onPauseLearning?: () => Promise<void>;
  captions?: boolean;
  keepTranscript?: boolean;
  onCaptionsChange?: (enabled: boolean) => void;
  play: PlayPractice;
  onLeave: () => void;
  onDestroy?: () => void;
  onTerm?: (term: string) => void;
  onRepair?: (item: CapturedLine, slot: RepairSlot, gotIt: boolean) => void;
  onProfile?: () => void;
  onAgain?: () => void;
  onSource?: (source: 'rules' | 'on_device' | 'in_cloud') => void;
  twin?: PracticeTwin;
  introExtras?: (container: HTMLElement) => void;
  rewriteLine?: (id: string, signal?: AbortSignal) => Promise<RowHelpRewrite | null>;
}

interface ActiveRound {
  plan: PracticeRound;
  session: ReturnType<typeof createPracticeSession>;
  playing?: PlayedLine;
  playingSince?: number;
  addressed?: PlayedLine;
  playbackEnded?: boolean;
  fallback: boolean;
  captioned: boolean;
  answers: PracticeAnswer[];
}

type Phase = 'intro' | 'round' | 'quiz' | 'end';

// The Work script still reads the existing feature lift. Give it the same slot as the posterior.
const legacyDiagnosticFeature: Record<SlotKind, PracticeFeature> = {
  word: 'unknown_word', phrase: 'unknown_word', number: 'number', time: 'number', date: 'deadline',
  condition: 'condition', negation: 'condition', correction: 'correction', name: 'name',
  length: 'long_sentence', speed: 'long_sentence',
};

export function practiceView(options: PracticeOptions) {
  const { lang, copy } = options;
  const t = practiceMessages[lang];
  const short = glance[lang];
  const dimensions: Record<Dimension, string> = {
    words: t.dimensionWords, figures: t.dimensionFigures, logic: t.dimensionLogic,
    changes: t.dimensionChanges, pace: t.dimensionPace,
  };
  let name = practiceName(options.name);
  const main = element('main', 'practice');
  const body = element('div', 'practice-body');
  const actions = element('footer', 'actionbar practice-actionbar');
  main.append(body, actions);

  let phase: Phase = 'intro';
  let disposed = false;
  let index = 0;
  let scenario: PracticeScenario = 'everyday';
  const completed: ActiveRound[] = [];
  let round: ActiveRound | undefined;
  let player: Playback | undefined;
  let closeMic: (() => void) | undefined;
  const helpLifetime = new AbortController();
  const rewrites = new Map<string, Promise<RowHelpRewrite | null>>();
  let micAvailable = false;
  let paused = false;
  let slower = false;
  let captions = options.captions ?? false;
  let live: ReturnType<typeof liveView> | undefined;
  let record: MeetingRecord | undefined;
  let asks = 0;
  const handled: MomentKind[] = [];
  const repairs = new Set<string>();
  let questions: {played: ActiveRound; question: PracticeQuestion}[] = [];
  let questionIndex = 0;
  let learningNoticeShown = false;
  let room: ReturnType<typeof practiceRoom> | undefined;
  let sessionStartedAt: number | undefined;
  let refreshRound = () => {};

  let showAddressed: (line: PlayedLine) => void = () => {};

  function clearMic(): void {
    const stop = closeMic;
    closeMic = undefined;
    stop?.();
  }

  function startMic(input: AnswerWindowOptions): void {
    clearMic();
    closeMic = openAnswerWindow(input);
  }

  function releaseRoom(): void {
    room?.dispose();
    room?.control.remove();
    room = undefined;
  }

  function destroy(): void {
    if (disposed) return;
    disposed = true;
    helpLifetime.abort();
    rewrites.clear();
    live?.dispose();
    releaseRoom();
    clearMic();
    player?.stop();
    round?.session.session.stop();
    round?.session.dispose();
    completed.length = 0;
    window.removeEventListener('pagehide', destroy);
    options.onDestroy?.();
  }

  function leave(): void {
    destroy();
    options.onLeave();
  }

  function actionBar(meta: string, primary?: HTMLButtonElement, other?: HTMLButtonElement): void {
    const lead = element('p', 'actionbar-left', meta);
    const center = element('div', 'actionbar-main');
    const end = element('div', 'actionbar-right');
    if (primary) center.append(primary);
    if (other) end.append(other);
    end.append(button(t.leave, leave, 'button link-button'));
    actions.replaceChildren(lead, center, end);
  }

  function intro(): void {
    const panel = element('section', 'practice-intro');
    const sample = element('div', 'practice-mic-sample');
    const check = button(short.microphone, () => {
      clearMic();
      const prompt = element('p', '', t.micPrompt);
      const heard = element('p', 'practice-heard');
      heard.setAttribute('role', 'status');
      heard.textContent = t.hearingYou;
      const stop = button(t.micStop, () => {
        clearMic();
        check.disabled = false;
        sample.replaceChildren();
        check.focus();
      });
      check.disabled = true;
      sample.replaceChildren(prompt, heard, stop);
      const proof = new MeetingSession('en');
      function finish(text: string, pin?: MeetingPin): void {
        check.disabled = false;
        clearMic();
        const message = element('p', '', text);
        message.setAttribute('role', 'status');
        sample.replaceChildren(message);
        if (pin) sample.append(ledgerGrid(pinList([pin]), false));
      }
      closeMic = openAnswerWindow({
        onInterim: (text) => { heard.textContent = [t.hearingYou, text].join(': '); },
        acceptFinal: (text) => {
          proof.ingest(text);
          return proof.pins.some((pin) => pin.previous);
        },
        onFinal: () => {
          const pin = proof.stop().pins.findLast((candidate) => candidate.previous);
          finish(t.micProof, pin);
        },
        onTimeout: () => finish(t.micNoPin),
        onError: () => finish(t.micError),
      });
      stop.focus();
    });
    check.classList.add('mic-check');
    check.hidden = !micAvailable;
    const instruction = element('h1', 'practice-lead', t.intro);
    instruction.tabIndex = -1;
    const scenarios = element('fieldset', 'practice-scenarios');
    scenarios.append(element('legend', '', t.scenario));
    for (const id of practiceScenarioOrder) {
      const choice = element('input');
      choice.type = 'radio';
      choice.name = 'practice-scenario';
      choice.value = id;
      choice.checked = id === scenario;
      choice.addEventListener('change', () => { if (choice.checked) scenario = id; });
      const label = element('label');
      label.append(choice, element('span', '', t[id]));
      scenarios.append(label);
    }
    const details = element('details', 'practice-options more');
    details.append(element('summary', '', short.options), element('p', '', short.headphones),
      element('p', '', t.fictionalVoices), check, sample);
    if (options.onNameChange) {
      const label = element('label', 'field-label', copy.ownName);
      const input = element('input');
      input.id = label.htmlFor = 'practice-name';
      input.type = 'text';
      input.autocomplete = 'off';
      input.maxLength = 60;
      input.placeholder = practiceName();
      input.value = options.name ?? '';
      input.addEventListener('change', () => {
        name = practiceName(input.value);
        options.onNameChange?.(input.value.trim());
      });
      details.append(label, input);
    }
    options.introExtras?.(details);
    const begin = button(t.begin, () => startRound(practiceScripts[scenario].rounds[0]), 'button primary btn-big');
    panel.append(instruction, scenarios, begin, details, button(t.leave, leave, 'link-button'));
    body.replaceChildren(panel);
    actions.replaceChildren();
  }

  function partsFor(item: CapturedLine, current: ActiveRound, resolvesRewind = false, learns = true): PartInteraction {
    return {
      slots: item.slots,
      onLost(part) {
        if (learns) current.session.timeline.direct(item.frame, part, 'part', true, { resolvesRewind });
      },
      onRepair(part, gotIt) {
        if (!learns) return;
        current.session.timeline.direct(item.frame, part, 'repair', true, { resolvesRewind });
        if (!gotIt) options.onRepair?.(item, part, false);
      },
    };
  }

  function wordsRow(line: CapturedLine): WordsRow {
    return { kind: 'words', id: line.script.id, at: line.line.at, text: line.script.text };
  }

  function helpFor(line: CapturedLine, current: ActiveRound, persona: PracticePersona) {
    return persona === 'you' ? line.help : options.twin?.help?.(line, persona,
      current.session.captured.slice(0, current.session.captured.indexOf(line)));
  }

  function displayRows(pins: readonly MeetingPin[], current?: ActiveRound, persona: PracticePersona = 'you'): DisplayRow[] {
    const visible = pins.filter((pin) => hasLedgerContent(pin, 'en', current?.session.session.originalForPin(pin.id)));
    if (!current?.plan.help) return visible;
    const words = current.session.captured.filter((line) => current.plan.lines.some(({id}) => id === line.script.id) && !line.pin && hasWordsRow(helpFor(line, current, persona)));
    return [...visible, ...words.map(wordsRow)].sort((a, b) => b.at - a.at);
  }

  function showModelHelp(row: HTMLElement, line: CapturedLine, current: ActiveRound, persona: PracticePersona,
    requestedReason = false): boolean {
    const help = helpFor(line, current, persona);
    if (!help) return false;
    const id = line.script.id;
    const rewrite = options.rewriteLine;
    drawRowHelp(row, help, { copy, lang, originalLanguage: 'en', requestedReason,
      onRepair: partsFor(line, current, requestedReason, persona === 'you').onRepair, previous: line.pin?.previous,
      rewrite: rewrite && persona === 'you' ? () => {
        const cached = rewrites.get(id);
        if (cached) return cached;
        const request = rewrite(id, helpLifetime.signal);
        rewrites.set(id, request);
        return request;
      } : undefined,
      onSource: options.onSource,
    });
    return true;
  }

  function practicePinRow(pin: DisplayRow, current?: ActiveRound, persona: PracticePersona = 'you', verdict?: string): HTMLLIElement {
    const captured = current?.session.captured.findLast((line) => pin.kind === 'words' ? line.script.id === pin.id : line.pin?.id === pin.id);
    const row = renderLedgerRow(pin, {
      copy, lang, conversationLanguage: 'en', original: captured?.script.text, verdict,
      onTerm: persona === 'you' ? options.onTerm : undefined, translation: options.translation,
      parts: captured && current && partsFor(captured, current, false, persona === 'you'),
    });
    if (captured && current?.plan.help && options.twin && !showModelHelp(row, captured, current, persona)) {
      const { reasons, glosses } = options.twin.advice(captured.line, persona);
      if (reasons.length) row.querySelector('.row-kind')?.append(element('span', 'row-reason', helpMessages[lang].watch + (lang === 'ja' ? '：' : ': ') + reasons.join(', ')));
      const what = row.querySelector('.row-what');
      for (const { term, plain } of glosses.slice(0, 2)) {
        const gloss = element('span', 'row-gloss');
        gloss.append(element('strong', '', term), ' ' + plain);
        what?.append(gloss);
      }
    }
    return row;
  }

  function pinList(pins: readonly MeetingPin[], current?: ActiveRound, persona: PracticePersona = 'you',
    verdicts?: ReadonlyMap<string, string>): HTMLOListElement {
    const list = element('ol', 'pin-rows practice-pins');
    for (const pin of displayRows(pins, current, persona)) list.append(practicePinRow(pin, current, persona, verdicts?.get(pin.id)));
    return list;
  }

  function ledgerGrid(list: HTMLOListElement, headings = true): HTMLElement {
    const grid = element('div', 'practice-ledger');
    if (headings && list.childElementCount) grid.append(renderLedgerHead(copy));
    grid.append(list);
    return grid;
  }

  function enterLive(current: ActiveRound): void {
    const heard = current.session;
    function targetLine(target: LivePartTarget): CapturedLine | undefined {
      return heard.captured.findLast((item) => 'rowId' in target
        ? item.pin?.id === target.rowId || item.script.id === target.rowId
        : item.line.at === target.at && (!target.text || item.script.text.includes(target.text)));
    }
    function reportSource(source: string): void {
      if (source === 'rules' || source === 'on_device' || source === 'in_cloud') options.onSource?.(source);
    }
    main.className = 'recorded';
    live = liveView({
      container: main, copy, lang, demo: true, title: copy.liveMeeting, conversationLanguage: 'en', ownName: name, session: heard.session,
      translation: options.translation, onTerm: options.onTerm, onSource: reportSource,
      speakerName: (line) => {
        const item = targetLine(line)?.script ?? (round?.playing?.text === line.text ? round.playing : undefined);
        return item && practiceSource(item.id)?.character.name;
      },
      wordRows: () => heard.captured.filter((item) => !item.pin && hasWordsRow(item.help)).map(wordsRow),
      modelHelp(target) {
        const item = targetLine(target);
        if (!item?.help) return;
        return { help: item.help, rewrite: options.rewriteLine && (() => rewrite(item.script.id)) };
      },
      parts(target) {
        const item = targetLine(target);
        if (item) return partsFor(item, current, 'at' in target);
      },
      onAsk() {
        asks++;
        heard.rewind(!round?.captioned);
      },
      onRepair(target, part, confirmed) {
        const item = targetLine(target);
        if (!item || !confirmed) return;
        const id = item.script.id + ':' + part.id;
        if (repairs.has(id)) return;
        repairs.add(id);
        handled.push(momentKind([part.supersededBy ? { kind: 'correction', correctedKind: part.kind } : part]));
        options.onRepair?.(item, part, true);
      },
      onRepairCount(kind, confirmed) {
        if (options.learning?.()) heard.session.countRepair(kind, confirmed);
      },
      onCloseRewind: () => heard.closeRewind(),
      onTogglePause() {
        if (round?.addressed) return;
        paused = !paused;
        if (paused) player?.pause();
        else player?.resume();
        live?.setState(paused ? 'paused' : 'listening');
      },
      onStop: finishPlayback,
    });
    const controls = main.querySelector<HTMLElement>('.actionbar-controls')!;
    const menu = element('details', 'recorded-options more');
    menu.append(element('summary', '', short.options));
    const speed = button(t.slower, () => {
      slower = !slower;
      speed.setAttribute('aria-pressed', String(slower));
      player?.setSlower(slower);
    });
    speed.setAttribute('aria-pressed', String(slower));
    const captionSwitch = element('input');
    captionSwitch.type = 'checkbox';
    captionSwitch.checked = captions;
    const label = element('label', 'switch');
    label.append(captionSwitch, ' ' + t.showCaptions);
    captionSwitch.addEventListener('change', () => {
      captions = captionSwitch.checked;
      if (round && captions) round.captioned = true;
      options.onCaptionsChange?.(captions);
      refreshRound();
    });
    room = practiceRoom(t, false, () => {});
    menu.append(speed, label, room.control, button(t.leave, leave, 'link-button'));
    controls.append(menu);
    const asked = element('section', 'asked');
    asked.hidden = true;
    asked.setAttribute('aria-live', 'assertive');
    main.querySelector('.session')!.after(asked, room.display, room.status);
    const noAudio = element('p', 'recorded-no-audio', short.noAudio);
    noAudio.setAttribute('role', 'status');
    noAudio.hidden = true;
    menu.before(noAudio);
    refreshRound = () => {
      const active = round;
      if (!active) return;
      const person = active.playing ?? active.addressed;
      const seat = practiceScripts[scenario].characters.findIndex(actor => actor.id === person?.speaker);
      room?.update({speaker: practiceScripts.work.characters[seat]?.id, addressed: Boolean(active.addressed)});
      noAudio.hidden = !active.fallback;
      captionSwitch.disabled = active.fallback;
      captionSwitch.checked = captions || active.fallback;
      live?.setCaption(captionSwitch.checked ? active.playing?.text ?? '' : '');
      live?.update();
    };
    showAddressed = (line) => {
      const active = round;
      const script = practiceSource(line.id);
      if (!active || !script?.line.addressed || !script.line.replies?.length || active.addressed) return;
      active.addressed = line;
      player?.pause();
      live?.setState('paused');
      refreshRound();
      const heading = element('h2', 'asked-label', script.character.name + t.askedYou);
      heading.tabIndex = -1;
      const question = element('p', 'asked-question', '“' + line.text + '”');
      question.lang = 'en';
      const replies = element('div', 'asked-actions');
      const status = element('p', 'practice-heard');
      status.setAttribute('role', 'status');
      status.hidden = true;
      function finish(): void {
        if (!active || active.addressed !== line || disposed || phase !== 'round') return;
        clearMic();
        active.addressed = undefined;
        const item = heard.captured.find(({script}) => script.id === line.id);
        if (item) {
          options.onSuccess?.('addressed', item, active.captioned);
          handled.push('addressed');
        }
        asked.hidden = true;
        asked.replaceChildren();
        live?.setState('listening');
        refreshRound();
        if (active.playbackEnded) nextRound(active);
        else player?.resume();
        main.querySelector<HTMLElement>('.rewind-button')?.focus({preventScroll: true});
      }
      if (micAvailable) {
        const say = button(t.answerOutLoud, () => {
          say.disabled = true;
          status.hidden = false;
          status.textContent = t.hearingYou;
          const retry = (message: string) => { clearMic(); say.disabled = false; status.textContent = message; };
          startMic({onInterim: (text) => { status.textContent = t.hearingYou + ': ' + text; }, onFinal: finish,
            onTimeout: () => retry(t.micSilence), onError: () => retry(t.micError)});
        });
        replies.append(say);
      }
      for (const reply of script.line.replies) {
        const pick = button(reply, finish);
        pick.lang = 'en';
        replies.append(pick);
      }
      asked.replaceChildren(heading, question, replies, status);
      asked.hidden = false;
      heading.focus({preventScroll: true});
    };
    live.update();
    main.querySelector<HTMLElement>('h1')?.focus();
  }

  function rewrite(id: string): Promise<RowHelpRewrite | null> {
    const cached = rewrites.get(id);
    if (cached) return cached;
    const request = options.rewriteLine?.(id, helpLifetime.signal) ?? Promise.resolve(null);
    rewrites.set(id, request);
    return request;
  }

  function nextRound(current: ActiveRound): void {
    if (index === 2) { finishPlayback(); return; }
    const next = ++index === 1 ? practiceScripts[scenario].rounds[1] : practiceFinalRound(scenario, {
      lift: (feature) => options.twin?.lift(feature) ?? 0,
      tendency: (dimension) => options.twin?.tendency(dimension) ?? 0,
    });
    startRound(next, current.session);
  }

  function finishPlayback(): void {
    if (!round || phase !== 'round') return;
    const current = round;
    phase = 'end';
    live?.dispose();
    live = undefined;
    releaseRoom();
    clearMic();
    player?.stop();
    current.session.closeRewind();
    current.session.timeline.flush(Date.now());
    current.session.timeline.discardObservations();
    const words = new Set(current.session.captured.flatMap(item => findTerms(item.script.text, 'en').map(entry => entry.term)));
    record = { ...current.session.session.stop(), id: crypto.randomUUID(), mode: 'demo', language: 'en', words: [...words] };
    questions = completed.flatMap(played => played.plan.questions.filter(q =>
      current.session.captured.some(({script}) => script.id === q.target)).map(question => ({played, question})));
    showMemo();
  }

  function startQuiz(): void {
    phase = 'quiz';
    main.className = 'practice';
    main.replaceChildren(body, actions);
    const { played: current, question } = questions[questionIndex];
    const quiz = quizView({
      t, question, index: questionIndex, total: questions.length, now: new Date(current.session.session.startedAt),
      captions: current.captioned, micAvailable, openMic: startMic, closeMic: clearMic,
      answer(choice) {
        if (disposed || phase !== 'quiz') return;
        const outcome = choice === question.answer ? 'caught' : 'missed';
        const line = current.session.captured.find(({ script }) => script.id === question.target);
        const diagnostic = line && choice !== null ? diagnosticSlot(line, question, choice) : undefined;
        const target = line && diagnosticSlot(line, question, question.answer);
        const error = choice !== null && question.errors?.[choice];
        const expectedError = question.errors?.find(tag => tag !== null);
        current.answers.push({
          question, choice, outcome, captioned: current.captioned,
          dimension: (error ? diagnosticDimensions[error] : undefined) ?? target?.dimension ??
            (expectedError ? diagnosticDimensions[expectedError] : undefined),
          diagnostic: Boolean(diagnostic && !current.captioned),
        });
        if (line && outcome === 'caught') {
          options.onSuccess?.('checkpoint', line, current.captioned, target);
          handled.push(momentKind(target ? [target] : line.slots));
        }
        if (line && diagnostic && !current.captioned && sessionStartedAt !== undefined) {
          current.session.diagnostic(line, diagnostic, outcome === 'missed');
          const evidence = {
            at: line.line.at,
            features: [legacyDiagnosticFeature[diagnostic.kind]],
            termIds: diagnostic.termId ? [diagnostic.termId] : [],
          };
          current.session.event({ type: 'practice-result', line: evidence, sessionStartedAt, outcome, captions: false, exposed: true });
        }
        const result = element('section', 'practice-result');
        result.setAttribute('role', 'status');
        const heading = element('h3', '', t[outcome]);
        heading.tabIndex = -1;
        result.append(heading, element('p', '', checkpointReason(question, lang)));
        body.append(result);
        const more = questionIndex + 1 < questions.length;
        actionBar('', button(more ? t.nextQuestion : short.done, () => {
          questionIndex++;
          if (more) startQuiz();
          else showMemo();
        }, 'button primary'));
        heading.focus();
      },
    });
    body.replaceChildren(quiz.panel);
    actions.replaceChildren();
    quiz.heading.focus();
  }

  function showMemo(): void {
    if (!record || !round) return;
    phase = 'end';
    const current = round;
    const snapshot = record;
    const memoryNote = options.onPracticeEnd?.();
    const phraseSpeakers = new Map<string, string>();
    const shared = new Set<string>();
    for (const {script} of current.session.captured) {
      const source = practiceSource(script.id);
      if (!source) continue;
      for (const entry of findTerms(script.text, 'en')) {
        if (entry.kind !== 'phrase') continue;
        if (phraseSpeakers.has(entry.id) && phraseSpeakers.get(entry.id) !== source.character.name) shared.add(entry.id);
        phraseSpeakers.set(entry.id, source.character.name);
      }
    }
    for (const id of shared) phraseSpeakers.delete(id);
    const screen = conversationMemo({
      lang, record: snapshot, ownName: name, asks, handled, phraseSpeakers,
      onKeep: async () => { if (options.onKeep) await options.onKeep(snapshot); else leave(); },
      onDelete: leave,
      checkYourself: questions.length && !questionIndex ? {label: t.checkYourself, run: startQuiz} : undefined,
    });
    const title = screen.querySelector('h1')!;
    title.tabIndex = -1;
    const results = completed.flatMap(({ answers }) => answers);
    const misses = results.filter((a) => a.outcome === 'missed');
    const first = misses[0];
    if (first) {
      const list = element('ol', 'missed-list');
      // AGENTS rule 19: one item to look at, never a list of misses.
      for (const answer of [first]) {
        const line = current.session.captured.find(({ script }) => script.id === answer.question.target);
        const item = missedItem(answer, line, name, lang, options.onTerm, options.translation);
        if (item) list.append(item);
      }
      screen.append(list);
    }
    const details = element('details', 'more');
    const panel = element('div', 'result-details');
    details.append(element('summary', '', short.details), panel);
    const facts = element('ul', 'practice-facts');
    for (const fact of formatPracticeFacts(results, lang)) facts.append(element('li', '', keepUnitsTogether(fact)));
    panel.append(facts);
    const guesses = element('div', 'practice-early-guesses');
    const statements = (options.twin?.earlyGuesses() ?? []).filter((dimension) => results
      .some((result) => result.dimension === dimension && result.outcome === 'missed' && result.diagnostic));
    if (!statements.length) guesses.append(element('p', 'quiet', t.early));
    for (const dimension of statements) {
      const guess = element('div', 'practice-early-guess');
      const statement = element('p', '', t.earlyGuess.replace('{kind}', dimensions[dimension]));
      const dismiss = button(t.notMe, () => {
        void options.twin?.notMe(dimension);
        guess.remove();
        if (!guesses.childElementCount) guesses.append(element('p', 'quiet', t.early));
        (guesses.querySelector('button') ?? title).focus();
      }, 'button link-button');
      dismiss.setAttribute('aria-label', t.notMe + ' · ' + dimensions[dimension]);
      guess.append(statement, dismiss);
      guesses.append(guess);
    }
    panel.append(guesses);
    const termIds = current.session.captured.flatMap(({ line }) => line.termIds);
    const words = options.twin?.newWords([...new Set(termIds)]) ?? [];
    panel.append(element('h3', '', t.newToYou));
    if (!words.length) panel.append(element('p', 'quiet', t.noNewWords));
    else {
      const list = element('ul', 'word-list');
      for (const term of words) {
        const item = element('li');
        item.append(options.onTerm ? button(term, () => options.onTerm?.(term), 'button link-button') : term);
        list.append(item);
      }
      panel.append(list);
    }
    const links = element('div', 'button-row');
    if (options.onGrowth) links.append(button(memoryMessages[lang].link, () => navigate(options.onGrowth), 'link-button'));
    if (options.firstLearningNotice) {
      panel.append(element('p', '', short.learning));
      if (!learningNoticeShown) options.onLearningNotice?.();
      learningNoticeShown = true;
      if (options.onPauseLearning) {
        const pause = button(short.pauseLearning, async () => {
          pause.disabled = true;
          await options.onPauseLearning?.();
          pause.textContent = short.learningPaused;
        }, 'link-button');
        links.append(pause);
      }
    }
    if (options.onProfile) links.append(button(options.firstLearningNotice ? twinMessages[lang].howYouListen : t.seeProfile,
      () => navigate(options.onProfile), 'link-button'));
    panel.append(links);
    screen.append(details);
    if (options.onAgain) panel.append(button(t.again, () => navigate(options.onAgain), 'link-button'));
    if (memoryNote) panel.append(memoryNote);
    const compare = element('section', 'practice-reveal practice-compare');
    const personaLabel = element('h3', '', t.listeningAs);
    personaLabel.id = 'practice-persona-label';
    const personas = element('div', 'button-row');
    personas.setAttribute('role', 'group');
    personas.setAttribute('aria-labelledby', personaLabel.id);
    const ledger = element('div', 'practice-persona-ledger');
    const choices = { you: t.you, alex: 'Alex', mika: 'Mika' };
    const switches = (Object.keys(choices) as PracticePersona[]).map((id) => ({
      id, control: button(choices[id], () => selectPersona(id)),
    }));
    for (const { control } of switches) personas.append(control);
    const finalIds = new Set(current.plan.lines.map(line => line.id));
    const finalPins = [...new Map(current.session.captured.filter(line => finalIds.has(line.script.id) && line.pin)
      .map(line => [line.pin!.id, line.pin!])).values()].reverse();
    function selectPersona(persona: PracticePersona): void {
      for (const { id, control } of switches) control.setAttribute('aria-pressed', String(id === persona));
      ledger.replaceChildren(ledgerGrid(pinList(finalPins, current, persona)));
    }
    details.addEventListener('toggle', () => {
      if (details.open && !ledger.childElementCount) selectPersona('you');
    });
    compare.append(personaLabel, personas, ledger);
    panel.append(compare);
    main.className = screen.className;
    main.replaceChildren(...screen.childNodes);
    title.focus();
  }

  function navigate(action?: () => void): void {
    if (!action) return;
    destroy();
    action();
  }

  function startRound(plan: PracticeRound, shared?: ActiveRound['session']): void {
    if (disposed) return;
    clearMic();
    player?.stop();
    player = undefined;
    if (sessionStartedAt === undefined) {
      sessionStartedAt = Date.now();
      void options.twin?.model?.observe({ type: 'listener-conversation', at: sessionStartedAt });
    }
    const startedAt = sessionStartedAt;
    const current: ActiveRound = {
      plan, session: shared ?? createPracticeSession(name, options.twin, startedAt, practiceScripts[scenario].characters, options.keepTranscript),
      fallback: false, captioned: captions, answers: [],
    };
    round = current;
    phase = 'round';
    paused = false;
    completed.push(current);
    if (!live) enterLive(current);
    options.onSource?.('rules');
    const isCurrent = () => !disposed && round === current && phase === 'round';
    const livePlayer = options.play(plan.lines.map(({ id }) => id), {
      rate: plan.rate, name, slower,
      onUnavailable: () => {
        if (!isCurrent()) return;
        current.fallback = true;
        current.captioned = true;
        refreshRound();
      },
      onLineStart: (line) => {
        if (!isCurrent() || current.addressed) return;
        current.playing = line;
        current.playingSince = Date.now();
        refreshRound();
      },
      onLineEnd: (line) => {
        if (!isCurrent() || current.addressed) return;
        const lineSpec = current.plan.lines.find(({ id }) => id === line.id);
        current.session.ingest(line, {
          listen: !captions && !current.fallback,
          durationMs: current.playingSince === undefined ? undefined : Date.now() - current.playingSince,
          phrases: lineSpec?.phrases,
        });
        const captured = current.session.captured.at(-1);
        if (captured) options.onLinePrediction?.(captured, startedAt, true);
        current.playing = undefined;
        current.playingSince = undefined;
        refreshRound();
        showAddressed(line);
      },
      onDone: () => {
        if (!isCurrent()) return;
        current.playbackEnded = true;
        if (!current.addressed) nextRound(current);
      },
    });
    if (isCurrent()) {
      player = livePlayer;
      if (current.addressed) player.pause();
    }
    else livePlayer.stop();
  }

  window.addEventListener('pagehide', destroy, { once: true });
  intro();
  void speechAvailability('en').then((available) => {
    if (disposed) return;
    micAvailable = available === 'available';
    if (phase !== 'intro') return;
    const check = body.querySelector<HTMLButtonElement>('.practice-intro .mic-check');
    if (check) check.hidden = !micAvailable;
  });
  return { main, destroy };
}
