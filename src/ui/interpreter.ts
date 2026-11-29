import type { AudioClip, Interpretation } from '../ai/prompts';
import type { TranslationLanguage } from '../ai/guard';
import { interpreterMessages } from '../i18n/interpreter';
import { keepItems, type KeepItem } from '../interpret/keep';
import { isPlain, checkedRestatement } from '../interpret/plain';
import { lines } from '../i18n/interpreter-lines';
import { ask, answer, checkedReplies, mergeReplies, reply as readyReply } from '../interpret/replies';
import type { Insight, Reply } from '../interpret/types';
import { understand } from '../interpret/understand';
import { RecentWords } from '../interpret/recent';
import { clampSlots, Slots, type Slotted } from '../interpret/slots';
import { lookupTerm } from '../dict';
import type { Language } from '../rules';
import type { SpeechError, SpeechSession } from '../speech';
import { button, element } from './dom';
import { waterline } from './waterline';
import './interpreter.css';

/**
 * The interpreter screen: what the other person says appears above the waterline with its translation,
 * and what the user could say back appears below it. Nothing here is stored.
 */
export type Interpreted = (Interpretation & { source: 'on_device' | 'in_cloud' }) | null;

export interface KeepDisplay { count: number; position: 'below' | 'above' }

export interface InterpreterOptions {
  lang: Language;
  from: Language;
  to: TranslationLanguage;
  /** The model's reading of a turn. `earlier` is the turn or two before it, for what a short line refers to. */
  interpret(text: string, signal: AbortSignal, earlier: readonly string[]): Promise<Interpreted>;
  /** A fast on-device translation shown while the replies are still being written. */
  translate?(text: string): Promise<string | null>;
  /** The user's own words put into the other person's language, on the device. Without it there is no such box. */
  compose?(text: string): Promise<string | null>;
  /** The audio route: a recorded turn in, what was said and its interpretation out. An empty `said` is silence. */
  interpretClip?(clip: AudioClip, signal: AbortSignal): Promise<(NonNullable<Interpreted> & { said: string }) | null>;
  listen(callbacks: {
    onFinal(text: string): void; onInterim(text: string): void; onError(error: SpeechError, code?: string): void;
    onClip(clip: AudioClip): void; onSpeaking(speaking: boolean): void;
  }): Promise<SpeechSession | null>;
  /** Watch mode: a video or lecture. Nobody waits for a reply, so the list below is what to keep, not what to say. */
  watch?: boolean;
  /** Watch mode display, as the user chose it: how many items stay in view (3 to 5) and where the list sits. */
  display?: KeepDisplay;
  onDisplay?(display: KeepDisplay): void;
  /** The page clock in milliseconds, for timing words (the tests set it). */
  now?(): number;
  /** Nothing can be heard here: the user types what the other person said instead. */
  typedOnly?: boolean;
  /** Starts the same conversation again after listening stopped. */
  onRestart(): void;
  /** Why a line came back without a translation, when the caller can tell. */
  blocked(): 'off' | 'quota' | null;
  onSource(source: 'on_device' | 'in_cloud'): void;
  onEnd(): void;
}

// Lines said within this pause are translated together: one request per turn, not per phrase.
const TURN_PAUSE_MS = 900;
// What a turn needs from the lines before it, and how many replies fit on a phone with the two fixed ones.
const EARLIER_TURNS = 2;
const MAX_SHOWN = 5;
// The keep list holds the newest items; a longer list would itself be something to search through.
const MAX_KEPT = 12;

interface Turn {
  box: HTMLElement; said: HTMLElement; meaning: HTMLElement; hint: HTMLElement;
  text: string; insight: Insight; earlier: readonly string[];
  /** The order the turns began in, so items said at the same moment keep the order they were said. */
  seq: number;
}

export function interpreterView(options: InterpreterOptions): { main: HTMLElement; stop(): void } {
  const t = interpreterMessages[options.lang];
  const plain = isPlain(options.from, options.to);
  const controller = new AbortController();
  const main = element('main', 'interpreter');

  const now = options.now ?? (() => performance.now());
  // When each word first appeared, for "What was that word?". In memory for a few seconds only (AGENTS rule 20).
  const recent = new RecentWords(options.from);
  let display: KeepDisplay = { count: clampSlots(options.display?.count), position: options.display?.position === 'above' ? 'above' : 'below' };
  main.dataset.keepPosition = display.position;

  const bar = element('div', 'session interpreter-bar');
  const state = element('h1', 'session-state', options.typedOnly ? t.typing : options.watch ? t.watching : t.listening);
  const wordButton = button(t.askWord, () => showWords(), 'button interpreter-word');
  const end = button(t.end, () => { stop(); options.onEnd(); }, 'button interpreter-end');
  bar.append(state, wordButton, end);

  const feed = element('div', 'interpreter-feed');
  feed.setAttribute('role', 'log');
  feed.setAttribute('aria-live', 'polite');
  const waiting = element('p', 'interpreter-waiting', options.typedOnly ? t.waitingTyped : t.waiting);
  const interim = element('p', 'interpreter-interim');
  interim.lang = options.from;
  interim.setAttribute('aria-hidden', 'true');
  feed.append(waiting, interim);

  const deep = element('section', 'deep interpreter-replies');
  const heading = element('h2', 'interpreter-heading');
  const headingText = element('span', '', options.watch ? t.keepHeading : t.youCanSay);
  const reference = element('span', 'interpreter-for');
  reference.lang = options.from;
  reference.hidden = true;
  heading.append(headingText, reference);
  const list = element('div', 'interpreter-reply-list');
  const note = element('p', 'interpreter-note');
  note.setAttribute('role', 'status');
  note.hidden = true;
  const kept = new Map<Turn, KeepItem[]>();
  // The same items the video mode pins, kept in a quiet list during a conversation: the listener does not have to
  // hold the first half of it in their head. Held on this screen only; leaving it clears it (AGENTS rule 20).
  const soFarBox = element('details', 'interpreter-sofar');
  const soFarList = element('ul', 'interpreter-sofar-list');
  soFarBox.hidden = true;
  soFarBox.append(element('summary', '', t.soFar), soFarList);

  deep.append(heading, list);
  if (!options.watch) deep.append(deckBox(), soFarBox);
  if (options.watch) deep.append(displayBox());
  deep.append(typeBox());
  if (options.compose && options.to !== 'es' && !options.watch) deep.append(composeBox(options.compose, options.to));
  deep.append(note);
  main.append(bar, feed, waterline(), deep);

  const alwaysMeans = plain ? interpreterMessages.en.alwaysMeans : t.alwaysMeans;
  const always: Reply[] = t.always.map((reply, index) => ({ ...reply, means: alwaysMeans[index] ?? '' }));
  let shown = '';
  // What the rules make of words that are still being said. It appears while the speaker is mid-sentence, dimmed,
  // and the final words replace it: a time may still change before the sentence ends, so it is never taken as settled.
  let provisional: KeepItem[] = [];
  let turnSeq = 0;
  // The keep list shows a few items in places that do not move, so what is read stays where it was read.
  const board = new Slots<KeepItem & Slotted>(display.count);

  /** The rules are quick enough to read every partial result as it arrives (see the timing test in keep.test.ts). */
  function preview(partial: string): void {
    const text = partial.trim();
    provisional = text ? (() => { const { act, focus } = understand(text, options.from, options.to); return keepItems(text, options.from, act, focus); })() : [];
    if (options.watch) showKept(); else showSoFar();
  }

  function showSoFar(): void {
    const items = [...kept.values()].reverse().flat().slice(0, MAX_KEPT);
    soFarBox.hidden = !items.length && !provisional.length;
    soFarList.replaceChildren(...[...provisional.map((item) => ({ item, now: true })), ...items.map((item) => ({ item, now: false }))].map(({ item, now }) => {
      const row = element('li', now ? 'is-provisional' : '', `${t.keepKinds[item.kind]}: ${item.keep}`);
      row.lang = options.from;
      return row;
    }));
  }
  // Items the listener has hidden to recall them. Nothing is counted and nothing is marked right or wrong
  // (AGENTS rule 19): the check is the listener's own.
  const hidden = new Set<string>();
  const blank = '＿＿＿';
  showReplies([], '');

  /** The words around a hidden item with a gap where it was. Without the item in them they would give it away. */
  function gap(said: string, keep: string): string {
    const word = keep.replace(/ \(not .*\)$/u, '');
    const at = said.toLowerCase().indexOf(word.toLowerCase());
    return at < 0 ? '' : `${said.slice(0, at)}${blank}${said.slice(at + word.length)}`;
  }

  /**
   * Watch mode: the newest few items, each in a place that does not move until it drops out. They stay until the
   * screen is left; nothing is stored. Tapping an item hides it, so it can be said from memory once and then checked
   * with a second tap; this is optional and nothing is counted.
   */
  function showKept(): void {
    const settled = [...kept.entries()].reverse().flatMap(([done, items]) => items.map((item, position) => ({ ...item, order: done.seq * 100 + position })));
    const wanted = [...provisional.map((item, position) => ({ ...item, now: true, order: (turnSeq + 1) * 100 + position })), ...settled];
    const places = board.update(wanted);
    const key = JSON.stringify([places, [...hidden], board.count]);
    if (key === shown) return;
    shown = key;
    if (!places.some(Boolean)) { list.replaceChildren(element('p', 'interpreter-keep-empty', t.keepEmpty)); return; }
    list.replaceChildren(...places.map((item, index) => {
      if (!item) {
        const space = element('div', 'interpreter-slot-empty');
        space.setAttribute('aria-hidden', 'true');
        return space;
      }
      const id = `${item.keep}\n${item.said}`;
      const covered = hidden.has(id);
      const card = element('button', 'interpreter-reply');
      card.type = 'button';
      card.dataset.keep = String(index);
      if (item.now) card.classList.add('is-provisional');
      card.setAttribute('aria-pressed', String(covered));
      const keep = element('span', 'reply-say', covered ? blank : item.keep);
      keep.lang = options.from;
      // With the item hidden, the words around it stay as the cue, with a gap where it was.
      const said = element('span', 'reply-means', covered ? (gap(item.said, item.keep) || t.keepHidden) : item.said);
      said.lang = options.from;
      card.append(element('span', 'reply-kind', t.keepKinds[item.kind]), keep, said);
      card.addEventListener('click', () => {
        if (!hidden.delete(id)) hidden.add(id);
        showKept();
        (list.querySelector(`[data-keep="${index}"]`) as HTMLElement | null)?.focus();
      });
      return card;
    }), element('p', 'interpreter-keep-empty', t.keepHide));
  }

  /** How many items stay in view and where the list sits: the listener's own choice, kept on this device. */
  function displayBox(): HTMLElement {
    const box = element('details', 'interpreter-display');
    const count = element('select');
    for (const n of [3, 4, 5]) {
      const option = element('option', '', String(n));
      option.value = String(n);
      count.append(option);
    }
    count.value = String(display.count);
    const position = element('select');
    for (const [value, label] of [['below', t.displayBelow], ['above', t.displayAbove]] as const) {
      const option = element('option', '', label);
      option.value = value;
      position.append(option);
    }
    position.value = display.position;
    const change = () => {
      display = { count: clampSlots(Number(count.value)), position: position.value === 'above' ? 'above' : 'below' };
      board.resize(display.count);
      main.dataset.keepPosition = display.position;
      shown = '';
      showKept();
      options.onDisplay?.(display);
    };
    count.addEventListener('change', change);
    position.addEventListener('change', change);
    const countField = element('label', 'field');
    countField.append(element('span', 'field-label', t.displayCount), count);
    const positionField = element('label', 'field');
    positionField.append(element('span', 'field-label', t.displayPosition), position);
    box.append(element('summary', '', t.displayOpen), countField, positionField);
    return box;
  }

  /**
   * "What was that word?" lists the words that appeared in the last few seconds, newest first. The listener picks
   * one: a word in the notebook gets its meaning, any other gets the question to ask the speaker.
   */
  function showWords(): void {
    if (main.querySelector('dialog.interpreter-words')) return;
    const dialog = element('dialog', 'interpreter-show interpreter-words');
    dialog.setAttribute('aria-label', t.wordTitle);
    const body = element('div', 'interpreter-words-body');
    const pickList = () => {
      const words = recent.candidates(now());
      if (!words.length) { body.replaceChildren(element('p', 'interpreter-keep-empty', t.wordNone)); return; }
      body.replaceChildren(...words.map((word) => {
        const entry = lookupTerm(word, options.from);
        const card = element('button', 'interpreter-reply');
        card.type = 'button';
        const say = element('span', 'reply-say', word);
        say.lang = options.from;
        card.append(say);
        if (entry) {
          const gloss = element('span', 'reply-means', entry.gloss);
          gloss.lang = options.from;
          card.append(gloss);
        }
        card.addEventListener('click', () => pickWord(word));
        return card;
      }));
    };
    const pickWord = (word: string) => {
      const entry = lookupTerm(word, options.from);
      const say = element('p', 'show-say', word);
      say.lang = options.from;
      const nodes: HTMLElement[] = [say];
      if (entry) {
        const meaning = options.to === 'ja' && options.from !== 'ja' && entry.ja ? entry.ja : entry.meaning;
        const text = element('p', 'show-means', `${t.wordMeaning}: ${meaning}`);
        text.lang = options.to === 'ja' && options.from !== 'ja' && entry.ja ? 'ja' : options.from;
        nodes.push(text);
      } else {
        nodes.push(element('p', 'show-means', t.wordUnknown));
        const ask = element('p', 'show-say', lines.meaningOf[options.from === 'ja' ? 1 : 0].replace('{word}', word));
        ask.lang = options.from;
        nodes.push(ask);
      }
      nodes.push(button(t.wordBack, pickList, 'button interpreter-words-back'));
      body.replaceChildren(...nodes);
    };
    pickList();
    const close = button(t.close, () => dialog.close(), 'button show-close');
    dialog.append(element('p', 'show-title', t.wordTitle), body, close);
    dialog.addEventListener('close', () => { dialog.remove(); wordButton.focus(); });
    main.append(dialog);
    dialog.showModal();
  }

  // The "?" key asks the same, outside a text box and while no other window is open.
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, select, [contenteditable]') || main.querySelector('dialog[open]')) return;
    event.preventDefault();
    showWords();
  };
  document.addEventListener('keydown', onKey);

  function showReplies(replies: readonly Reply[], focus: string): void {
    if (options.watch) { showKept(); return; }
    // Asking to repeat is always on offer, also with AI off.
    const cards = [...replies, ...always.filter(({ say }) => !replies.some((reply) => reply.say === say))].slice(0, MAX_SHOWN);
    // The same cards are not drawn again: a list someone is reading must not flicker.
    const key = JSON.stringify([cards.map(({ kind, say, means }) => [kind, say, means]), focus]);
    if (key === shown) return;
    shown = key;
    reference.hidden = !replies.length || !focus;
    reference.textContent = focus ? t.replyFor.replace('{line}', focus.length > 80 ? `…${focus.slice(-80)}` : focus) : '';
    list.replaceChildren(...cards.map((reply) => {
      const card = element('button', 'interpreter-reply');
      card.type = 'button';
      const say = element('span', 'reply-say', reply.say);
      say.lang = options.from;
      const means = element('span', 'reply-means', reply.means);
      means.lang = options.to;
      card.append(element('span', 'reply-kind', t.kinds[reply.kind]), say, means);
      card.addEventListener('click', () => showLarge(reply, card));
      return card;
    }));
  }

  function showLarge(reply: Pick<Reply, 'say' | 'means'>, opener: HTMLElement): void {
    const dialog = element('dialog', 'interpreter-show');
    const title = options.watch ? t.keepHeading : t.showTitle;
    dialog.setAttribute('aria-label', title);
    const say = element('p', 'show-say', reply.say);
    say.lang = options.from;
    const means = element('p', 'show-means', reply.means);
    means.lang = options.to;
    const close = button(t.close, () => dialog.close(), 'button show-close');
    dialog.append(element('p', 'show-title', title), say, means, close);
    dialog.addEventListener('close', () => { dialog.remove(); opener.focus(); });
    main.append(dialog);
    dialog.showModal();
  }

  // The conversation deck: cards that fit whatever was just said. They show the line was heard, keep the speaker
  // talking, buy a pause, change the subject, or end the conversation. None of them guesses how anyone feels.
  function deckBox(): HTMLElement {
    const box = element('details', 'interpreter-deck');
    const cards = element('div', 'interpreter-deck-list');
    for (const template of [answer(lines.iSee), ask(lines.tellMore), ask(lines.giveMoment), ask(lines.changeTopic), answer(lines.wrapUp)]) {
      const card = readyReply(template, options.from, options.to);
      const item = element('button', 'interpreter-card');
      item.type = 'button';
      const say = element('span', 'reply-say', card.say);
      say.lang = options.from;
      const means = element('span', 'reply-means', card.means);
      means.lang = options.to;
      item.append(say, means);
      item.addEventListener('click', () => showLarge(card, item));
      cards.append(item);
    }
    box.append(element('summary', '', t.deckOpen), cards);
    return box;
  }

  // A line typed in as if it had been heard: for a noisy room, a browser that cannot listen, or a quick try-out.
  function typeBox(): HTMLElement {
    const box = element('details', 'interpreter-type');
    box.open = Boolean(options.typedOnly);
    const label = element('label', 'field');
    const input = element('textarea');
    input.rows = 2;
    input.lang = options.from;
    label.append(element('span', 'field-label', t.typeLabel), input);
    const add = button(t.typeAdd, () => {
      const words = input.value.trim();
      if (!words) { input.focus(); return; }
      input.value = '';
      hear(words);
      input.focus();
    }, 'button primary');
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); add.click(); }
    });
    box.append(element('summary', '', t.typeOpen), label, add);
    return box;
  }

  // The user's own words, put into the other person's language on this device, then shown large.
  function composeBox(compose: (text: string) => Promise<string | null>, mine: TranslationLanguage): HTMLElement {
    const box = element('details', 'interpreter-compose');
    const label = element('label', 'field');
    const input = element('textarea');
    input.rows = 2;
    input.lang = mine;
    label.append(element('span', 'field-label', t.composeLabel.replace('{language}', t.languages[mine])), input);
    const result = element('p', 'interpreter-note');
    result.setAttribute('role', 'status');
    result.textContent = t.composeNote;
    const show = button(t.composeShow.replace('{language}', t.languages[options.from]), async () => {
      const words = input.value.trim();
      if (!words) { input.focus(); return; }
      show.disabled = true;
      result.textContent = t.translating;
      const translated = await compose(words).catch(() => null);
      show.disabled = false;
      if (controller.signal.aborted) return;
      if (!translated) { result.textContent = t.composeFailed; return; }
      result.textContent = t.composeNote;
      showLarge({ say: translated, means: words }, show);
    }, 'button primary');
    box.append(element('summary', '', t.composeOpen), label, show, result);
    return box;
  }

  let turn: Turn | undefined;
  let pause: ReturnType<typeof setTimeout> | undefined;
  let chain = Promise.resolve();
  const heardBefore: string[] = [];

  function hear(text: string): void {
    if (controller.signal.aborted) return;
    recent.final(text, now());
    waiting.hidden = true;
    provisional = [];
    turn ??= newTurn('');
    turn.text = turn.text ? `${turn.text} ${text}` : text;
    turn.said.textContent = turn.text;
    // The rules read the turn as it grows, so the replies are there before the pause ends.
    read(turn);
    feed.scrollTop = feed.scrollHeight;
    clearTimeout(pause);
    pause = setTimeout(finishTurn, TURN_PAUSE_MS);
  }

  function newTurn(text: string): Turn {
    const box = element('article', 'interpreter-turn');
    const said = element('p', 'turn-said', text);
    said.lang = options.from;
    // In plain English mode nothing is being translated: the line stays empty until the rules have read it.
    const meaning = element('p', 'turn-meaning', plain ? '' : t.translating);
    meaning.lang = options.to;
    meaning.hidden = plain;
    meaning.dataset.state = 'pending';
    const hint = element('p', 'turn-hint');
    hint.lang = options.to;
    hint.hidden = true;
    box.append(said, meaning, hint);
    interim.before(box);
    return { box, said, meaning, hint, text, insight: understand('', options.from, options.to), earlier: [], seq: ++turnSeq };
  }

  /** What the rules make of the turn so far: its replies at once, and the usual meaning of an expression. */
  function read(done: Turn): void {
    done.insight = understand(done.text, options.from, options.to);
    const { note: usual, plain: plainLine } = done.insight;
    // The rules' plain line is shown until a model's restatement, which is checked first, takes its place.
    if (plain && done.meaning.dataset.state !== 'done') {
      done.meaning.textContent = plainLine ?? '';
      done.meaning.hidden = !plainLine;
    }
    done.hint.textContent = usual ? t.noteLine.replace('{phrase}', usual.phrase).replace('{usually}', usual.usually) : '';
    done.hint.hidden = !usual;
    kept.set(done, keepItems(done.text, options.from, done.insight.act, done.insight.focus));
    if (!options.watch) showSoFar();
    showReplies(done.insight.replies, done.insight.focus);
  }

  // The audio route: the recording is the turn, and its words arrive with the translation.
  function hearClip(clip: AudioClip): void {
    waiting.hidden = true;
    const done = newTurn(t.heard);
    done.text = '';
    done.said.dataset.state = 'pending';
    feed.scrollTop = feed.scrollHeight;
    settle(done, async () => {
      const result = await options.interpretClip?.(clip, controller.signal).catch(() => null) ?? null;
      if (result && !result.said) { done.box.remove(); return undefined; }
      if (result) {
        done.said.textContent = result.said;
        delete done.said.dataset.state;
        done.text = result.said;
        read(done);
      }
      return result;
    });
  }

  function finishTurn(): void {
    const done = turn;
    turn = undefined;
    if (!done) return;
    done.earlier = heardBefore.slice(-EARLIER_TURNS);
    heardBefore.push(done.text);
    // The translation does not wait for the replies: it is what the listener needs first.
    const quick = options.translate?.(done.text).catch(() => null).then((text) => {
      if (!text || controller.signal.aborted || done.meaning.dataset.state !== 'pending') return false;
      done.meaning.dataset.state = 'done';
      done.meaning.textContent = text;
      options.onSource('on_device');
      feed.scrollTop = feed.scrollHeight;
      return true;
    }) ?? Promise.resolve(false);
    settle(done, async () => {
      const result = await options.interpret(done.text, controller.signal, done.earlier).catch(() => null);
      // Without replies the line still counts as translated when the fast translation arrived.
      if (!result && await quick) return undefined;
      return result;
    });
  }

  function settle(done: Turn, request: () => Promise<Interpreted | undefined>): void {
    // One request at a time, in the order things were said.
    chain = chain.then(async () => {
      if (controller.signal.aborted) return;
      const result = await request();
      if (controller.signal.aborted || result === undefined) return;
      if (!result && plain) {
        // The rules already said what they could; only a used-up cloud limit is worth a word.
        note.textContent = options.blocked() === 'quota' ? t.plainQuota : '';
        note.hidden = !note.textContent;
        return;
      }
      if (!result) {
        const reason = options.blocked();
        done.meaning.dataset.state = 'none';
        done.meaning.textContent = t.noTranslation;
        note.textContent = reason === 'quota' ? t.quota : reason === 'off' ? t.aiOff : '';
        note.hidden = !note.textContent;
        return;
      }
      note.hidden = true;
      const heard = [done.text, ...done.earlier].join(' ');
      if (plain) {
        // A restatement is kept only when its times, dates and amounts are exactly the line's.
        const restated = checkedRestatement(result.translation, done.text);
        if (restated) { done.meaning.textContent = restated; done.meaning.hidden = false; done.meaning.dataset.state = 'done'; }
      } else {
        if (done.meaning.dataset.state !== 'done') done.meaning.textContent = result.translation;
        done.meaning.dataset.state = 'done';
      }
      options.onSource(result.source);
      // The model's replies must be short, in the speaker's language and invent no figure or name; they refine the
      // rule replies in place, so the list does not move while it is being read.
      const checked = checkedReplies(result.replies, heard, options.from);
      showReplies(mergeReplies(done.insight.replies, checked), done.insight.focus);
      feed.scrollTop = feed.scrollHeight;
    });
  }

  let session: SpeechSession | null = null;
  function stop(): void {
    if (controller.signal.aborted) return;
    controller.abort();
    clearTimeout(pause);
    document.removeEventListener('keydown', onKey);
    recent.clear();
    board.clear();
    session?.stop();
  }

  function stopped(error: SpeechError | 'start', code = ''): void {
    state.textContent = error === 'permission' ? t.micDenied : t.stopped;
    main.dataset.state = 'stopped';
    waiting.hidden = true;
    const again = button(t.again, () => { stop(); options.onRestart(); }, 'button interpreter-again');
    const detail = element('p', 'interpreter-code', `${t.code} ${code || error}`);
    feed.append(again, detail);
  }

  void options.listen({
    onFinal: hear,
    onInterim: (text) => { interim.textContent = text; recent.partial(text, now()); preview(text); if (text) feed.scrollTop = feed.scrollHeight; },
    onError: stopped,
    onClip: hearClip,
    onSpeaking: (speaking) => { main.dataset.speaking = String(speaking); },
  }).then((started) => {
    if (controller.signal.aborted) started?.stop();
    else if (!started) { if (main.dataset.state !== 'stopped') stopped('start'); }
    else session = started;
  });

  return { main, stop };
}
