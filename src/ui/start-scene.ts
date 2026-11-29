import { liveGlance } from '../i18n/live-glance';
import type { Language } from '../rules';
import { element } from './dom';

/**
 * The Start example, shown the way the live screen shows it: a line someone says above the waterline,
 * and what Subtext catches from it below. Three short scenes play once, then rest on the first.
 * Without motion (reduced motion, or no matchMedia) the first scene is shown complete and nothing moves.
 */
interface Scene {
  kind: 'phrase' | 'changed' | 'asked';
  place: string;
  said: string;
  /** The caught value; figures carry a unit and a previous value. */
  value: Record<Language, string>;
  unit?: string;
  previous?: string;
  /** A reply the interpreter offers for the line, in the speaker's language. */
  reply: string;
}

export interface StartSceneCopy {
  sample: string;
  meaning: string;
  /** Label of a scene picker button, with {n}. */
  pick: string;
  /** Where the first scene happens, and the label of the reply line. */
  place: string;
  say: string;
}

const WORD_STEP = 110;
const CATCH_AFTER = 350;
const HOLD = 3200;

export interface StartScene {
  /** Goes at the end of the section above the waterline. */
  said: HTMLElement;
  /** Goes at the top of the section below the waterline. */
  caught: HTMLElement;
  stop(): void;
}

export function startScene(lang: Language, copy: StartSceneCopy): StartScene {
  const labels = liveGlance[lang];
  // The first scene is here at once. The others (src/i18n/start-scenes.ts) are added when they have loaded.
  const all: Scene[] = [{
    kind: 'phrase', place: copy.place, said: copy.sample, value: { en: copy.meaning, ja: copy.meaning }, reply: 'So you might not make it?',
  }];
  const said = element('p', 'start-sample start-said');
  const place = element('span', 'said-place');
  const speaker = element('strong', 'said-speaker', labels.someone);
  const quote = element('span', 'sample-quote');
  quote.lang = 'en';
  said.append(place, speaker, ' ', quote);

  const caught = element('div', 'start-sample start-catch');
  const card = element('div', 'start-catch-card');
  const label = element('span', 'glance-label');
  const value = element('p', 'sample-meaning');
  const previous = element('p', 'glance-previous');
  const say = element('p', 'sample-say');
  const sayText = element('strong', 'say-text');
  sayText.lang = 'en';
  say.append(element('span', 'glance-label', copy.say), sayText);
  card.append(label, value, previous, say);
  const picker = element('div', 'start-scenes');
  picker.setAttribute('role', 'group');
  const picks: HTMLButtonElement[] = [];
  let picked = false;
  function addPick(): void {
    const index = picks.length;
    const pick = element('button', 'start-scene-pick');
    pick.type = 'button';
    pick.setAttribute('aria-label', copy.pick.replace('{n}', String(index + 1)));
    pick.setAttribute('aria-pressed', String(index === 0));
    pick.addEventListener('click', () => { picked = true; stop(); show(index, false); });
    picks.push(pick);
    picker.append(pick);
  }
  addPick();
  caught.append(card, picker);

  let timers: ReturnType<typeof setTimeout>[] = [];
  const stop = () => { timers.forEach(clearTimeout); timers = []; };
  const later = (run: () => void, ms: number) => { timers.push(setTimeout(run, ms)); };

  function show(index: number, animate: boolean): number {
    const scene = all[index]!;
    picks.forEach((pick, at) => pick.setAttribute('aria-pressed', String(at === index)));
    place.textContent = scene.place;
    sayText.textContent = scene.reply;
    const words = scene.said.split(' ');
    quote.replaceChildren(...words.flatMap((word, at) => {
      const part = element('span', animate ? 'said-word' : '', word);
      if (animate) part.style.animationDelay = `${at * WORD_STEP}ms`;
      return at ? [' ', part] : [part];
    }));
    label.textContent = scene.kind === 'changed' ? labels.changed : scene.kind === 'asked' ? labels.asked : labels.phrase;
    value.replaceChildren(scene.value[lang]);
    value.lang = scene.kind === 'phrase' ? lang : 'en';
    if (scene.unit) value.append(' ', element('span', 'glance-unit', scene.unit));
    card.dataset.kind = scene.kind;
    previous.replaceChildren();
    previous.hidden = !scene.previous;
    if (scene.previous) previous.append(element('del', '', scene.previous));
    const saying = animate ? words.length * WORD_STEP + CATCH_AFTER : 0;
    card.classList.remove('is-surfacing');
    card.classList.toggle('is-waiting', animate);
    if (animate) later(() => { card.classList.remove('is-waiting'); card.classList.add('is-surfacing'); }, saying);
    return saying;
  }

  const moves = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: no-preference)').matches;
  const firstEnds = moves ? show(0, true) + HOLD : 0;
  if (!moves) show(0, false);
  const startedAt = Date.now();
  let stopped = false;
  void import('../i18n/start-scenes').then(({ moreScenes }) => {
    if (stopped) return;
    for (const more of moreScenes) {
      all.push({ ...more, place: more.place[lang] });
      addPick();
    }
    if (!moves || picked) return;
    // One pass through the scenes, then rest on the first. Choosing a scene in the picker stops the play.
    const order = [...all.keys(), 0];
    const play = (step: number) => {
      const saying = show(order[step]!, true);
      if (step + 1 < order.length) later(() => play(step + 1), saying + HOLD);
    };
    later(() => play(1), Math.max(0, firstEnds - (Date.now() - startedAt)));
  });
  return { said, caught, stop: () => { stopped = true; stop(); } };
}
