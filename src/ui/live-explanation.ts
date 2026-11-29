import type { Language } from '../i18n';
import { liveGlance } from '../i18n/live-glance';
import { findTermSpans, lookupTermById } from '../dict';
import type { MeetingPin, TranscriptLine } from '../meeting';
import { lineLoads } from '../model/loads';
import { plainRestatement } from '../model/restatement';
import { repairTarget, type RepairSlot } from '../model/repair';
import { button, element } from './dom';
import { type RowHelp } from './model-help';
import type { PartInteraction } from './which-part';
import type { TranslationControl } from './translation';

interface ExplanationOptions {
  line?: TranscriptLine;
  pin?: MeetingPin;
  help?: RowHelp;
  lang: Language;
  language: Language;
  speaker: string;
  seconds: number;
  translation?: TranslationControl;
  interaction?: PartInteraction;
  repairFor: (part?: RepairSlot) => HTMLElement;
  onGotIt: () => void;
}

export function explanationView({ line, pin, help, lang, language, speaker, seconds, translation,
  interaction, repairFor, onGotIt }: ExplanationOptions): HTMLElement {
  const labels = liveGlance[lang];
  const section = element('section', 'explanation');
  section.setAttribute('aria-label', labels.meaning);
  section.tabIndex = -1;
  const text = line?.text ?? '';
  const known = interaction?.slots ?? (line ? lineLoads(text, language, pin ? [pin] : [], { now: new Date(line.at) }) : []);
  const explained = help?.phraseExplained ? known.find((value) => value.kind === 'phrase' && value.termId) : undefined;
  const slot = repairTarget(known, explained ?? help?.decision.likelyLost);
  const phrase = text && findTermSpans(text, language).find(({ entry }) => entry.kind === 'phrase' && (!slot || slot.kind === 'phrase'));
  const detail = slot?.termId ? lookupTermById(slot.termId)?.entry : undefined;
  const markText = phrase ? text.slice(phrase.start, phrase.end) : slot?.text;
  const meaning = (phrase ? phrase.entry.gloss : detail?.gloss) ?? help?.restatement ??
    (slot?.supersededBy || (pin?.previous && (pin.clockText ?? pin.dueText ?? pin.numberText)) ||
    (slot && slot.kind !== 'length' && slot.kind !== 'speed' && slot.text) ||
    plainRestatement(text, pin ? [pin] : [], language, pin));
  if (line) {
    const when = seconds <= 0 ? labels.justNow : seconds === 1 ? labels.secondAgo :
      labels.secondsAgo.replace('{seconds}', new Intl.NumberFormat(lang).format(seconds));
    section.append(element('p', 'explanation-who', speaker + ' · ' + when));
    const quote = element('blockquote', 'explanation-quote');
    quote.lang = language;
    const start = markText ? text.toLocaleLowerCase(language).indexOf(markText.toLocaleLowerCase(language)) : -1;
    if (start < 0 || !markText) quote.textContent = text;
    else quote.append(text.slice(0, start), element('mark', '', text.slice(start, start + markText.length)), text.slice(start + markText.length));
    const plain = element('p', 'explanation-meaning', meaning || text);
    plain.lang = language;
    section.append(quote, plain);
    const why = pin?.previous ? labels.changedWhy : phrase ? phrase.entry.meaning : undefined;
    if (why && why !== meaning) {
      const reason = element('p', 'explanation-why', why);
      reason.lang = pin?.previous ? lang : language;
      section.append(reason);
    }
    if (translation) section.append(translation(text, meaning || text));
  } else section.append(element('p', 'explanation-meaning', labels.noSpeech));

  const controls = element('div', 'explanation-actions');
  const repair = element('div', 'explanation-repair');
  const reportable = slot;
  const gotIt = button(labels.understood, () => {
    if (reportable) interaction?.onRepair?.(reportable, true);
    onGotIt();
  });
  const lost = button(labels.stillLost, () => {
    lost.disabled = true;
    if (reportable) interaction?.onLost(reportable);
    repair.replaceChildren(repairFor(reportable));
    repair.querySelector<HTMLElement>('button')?.focus();
  });
  if (help?.decision.requiresRepair) repair.append(repairFor(reportable));
  controls.append(gotIt, lost);
  section.append(controls, repair);
  return section;
}
