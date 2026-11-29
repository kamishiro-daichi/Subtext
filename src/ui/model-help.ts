import type { InferenceSource } from '../ai';
import { lookupTermById } from '../dict';
import type { Copy, Language } from '../i18n';
import { helpMessages } from '../i18n/help';
import { practiceRecapMessages } from '../i18n/practice-recap';
import { chooseHelp, displayedHelp, HELP_TARGETS, lineStakes, type HelpDecision, type HelpPreference } from '../model/help';
import { posteriorFor, type ListenerPosterior } from '../model/listener';
import { listenerStatements } from '../model/statements';
import { practiceRecapDisclosure } from '../practice/recap-view';
import { plainRestatement } from '../model/restatement';
import type { LedgerPin, Pin } from '../rules';
import type { Slot } from '../model/loads';
import { element } from './dom';
import { drawAutomaticRepair, type RepairOutcome } from './repair';

export interface RowHelp {
  decision: HelpDecision;
  glosses: readonly { term: string; plain: string }[];
  phraseExplained?: boolean;
  restatement?: string;
  original?: string;
  oftenMissed?: boolean;
}

export interface HeardForHelp {
  slots: readonly Slot[];
  pins: readonly Pin[];
  text: string;
  backlog: number;
  speaker?: string;
}

export function modelRowHelp(profile: { enabled: boolean; listener?: ListenerPosterior }, heard: HeardForHelp, lang: Language,
  originalLanguage: Language, preference: HelpPreference = 'normal', name?: string, pin?: LedgerPin): RowHelp {
  const posterior = posteriorFor(profile);
  const decision = chooseHelp(posterior, profile.enabled ? heard.slots : [], {
    target: HELP_TARGETS[preference], stakes: lineStakes(heard.pins, name), backlog: heard.backlog,
  });
  const hardest = decision.likelyLost;
  const phrase = heard.slots.find((slot) => slot.kind === 'phrase' && slot.termId && lookupTermById(slot.termId));
  const glosses = decision.level >= 2 ? helpGlosses(phrase ? [phrase] : heard.slots, lang) : [];
  const phraseExplained = Boolean(phrase && glosses.length);
  let restatement: string | undefined;
  if (decision.level === 3 && !phraseExplained) {
    const text = plainRestatement(heard.text, heard.pins, originalLanguage, pin);
    if (!sameWording(text, heard.text, originalLanguage)) restatement = text;
  }
  return {
    phraseExplained, glosses,
    decision, restatement, original: heard.text,
    oftenMissed: hardest && listenerStatements(posterior)
      .some(({ dimension, kind }) => dimension === hardest.dimension && kind !== 'strength'),
  };
}

const wordSegmenters = { en: new Intl.Segmenter('en', { granularity: 'word' }), ja: new Intl.Segmenter('ja', { granularity: 'word' }) };

function words(text: string, lang: Language): string[] {
  const expanded = text.normalize('NFKC').toLowerCase().replaceAll('’', "'")
    .replace(/\bwon't\b/gu, 'will not').replace(/\bcan't\b/gu, 'can not').replace(/\bshan't\b/gu, 'shall not')
    .replace(/n't\b/gu, ' not').replace(/'re\b/gu, ' are').replace(/'m\b/gu, ' am').replace(/'ll\b/gu, ' will')
    .replace(/'ve\b/gu, ' have').replace(/'d\b/gu, ' would').replace(/'s\b/gu, ' is');
  return [...wordSegmenters[lang].segment(expanded)].filter((part) => part.isWordLike).map((part) => part.segment);
}

/** Multiset intersection as a share of the longer sentence; repeated words each need a match. */
export function sameWording(left: string, right: string, lang: Language): boolean {
  const first = words(left, lang);
  const second = words(right, lang);
  const counts = new Map<string, number>();
  for (const word of first) counts.set(word, (counts.get(word) ?? 0) + 1);
  let common = 0;
  for (const word of second) {
    const count = counts.get(word) ?? 0;
    if (count > 0) {
      common++;
      counts.set(word, count - 1);
    }
  }
  return common >= 0.8 * Math.max(first.length, second.length);
}

export function hasWordsRow(help?: RowHelp): boolean {
  return Boolean(help && help.decision.level >= 2 && help.glosses.length);
}

export interface RowHelpRewrite {
  text: string;
  source: InferenceSource;
  sentText?: string;
  sentInstruction?: string;
}

export function slotReason(slot: Slot | undefined, lang: Language): string {
  if (!slot) return '';
  const copy = helpMessages[lang];
  if (slot.kind === 'word' || slot.kind === 'phrase') return copy[slot.kind] + slot.text;
  return copy[slot.kind];
}

export function helpGlosses(slots: readonly Slot[], lang: Language): RowHelp['glosses'] {
  const found = new Set<string>();
  const glosses: { term: string; plain: string }[] = [];
  for (const slot of slots) {
    if (glosses.length === 2) break;
    if (!slot.termId || slot.load <= 0 || found.has(slot.termId)) continue;
    const entry = lookupTermById(slot.termId)?.entry;
    if (!entry) continue;
    found.add(slot.termId);
    const prefix = slot.kind === 'phrase' ? helpMessages[lang].usually : '';
    glosses.push({ term: entry.term, plain: prefix + entry.gloss });
  }
  return glosses;
}

export function drawRowHelp(row: HTMLElement, help: RowHelp, {
  lang, originalLanguage, requestedReason = false, rewrite, onSource, onRepair, previous,
}: { copy: Copy; lang: Language; originalLanguage: Language; requestedReason?: boolean;
  rewrite?: () => Promise<RowHelpRewrite | null>; onSource?: (source: InferenceSource) => void;
  onRepair?: RepairOutcome; previous?: string; }): void {
  const level = displayedHelp(help.decision, requestedReason);
  row.dataset.helpLevel = String(level);
  const existingRepair = row.querySelector('.automatic-repair');
  if (existingRepair) row.insertBefore(existingRepair, row.querySelector('.row-original-panel'));
  row.querySelectorAll('.model-help').forEach((part) => part.remove());
  const lost = help.decision.requiresRepair ? help.decision.likelyLost : undefined;
  const repair = lost?.kind === 'correction' && !lost.previous && previous ? { ...lost, previous } : lost;
  const repairDisclosure = drawAutomaticRepair(row, repair, lang, originalLanguage, onRepair, help.original ?? '');
  if (!level) return;
  const labels = helpMessages[lang];
  const slot = help.decision.likelyLost;
  if (slot && slot.kind !== 'phrase' && slot.kind !== 'length' && slot.kind !== 'speed') {
    const needle = slot.text.normalize('NFKC').toLowerCase().trim();
    const contains = (node: Element) => needle && node.textContent?.normalize('NFKC').toLowerCase().includes(needle);
    const line = [...row.querySelectorAll('.row-what, .row-who, .row-when, :scope > p:first-of-type')];
    const marked = line.some((field) => [...field.querySelectorAll('mark, strong, .term, .catch, .changed')].some(contains));
    const explained = slot.termId && help.glosses.some((gloss) => gloss.term === lookupTermById(slot.termId!)?.entry.term);
    if (line.some(contains) && !marked && !explained && !(slot.kind === 'correction' && row.querySelector('.changed'))) {
      const label = help.oftenMissed ? labels.often : labels.watch;
      (row.querySelector('.row-kind, .row-summary') ?? row).append(element('span', 'row-reason model-help',
        label + (lang === 'ja' ? '：' : ': ') + slotReason(slot, lang)));
    }
  }
  const panel = row.querySelector('.automatic-repair, .row-original-panel');
  if (level >= 2 && help.glosses.length) {
    const gloss = element('p', 'row-gloss model-help');
    for (const { term, plain } of help.glosses) {
      const item = element('span');
      item.append(element('b', '', term), lang === 'en' ? ': ' : '：', plain);
      gloss.append(item);
    }
    row.insertBefore(gloss, panel);
  }
  if (level !== 3 || help.phraseExplained || (!help.restatement && !rewrite)) return;
  const plain = element('div', 'row-restatement model-help');
  const text = element('p', '', help.restatement);
  text.lang = originalLanguage;
  plain.append(text);
  plain.hidden = !help.restatement;
  row.insertBefore(plain, panel);
  if (help.restatement && repairDisclosure) {
    plain.classList.add('with-repair');
    plain.append(repairDisclosure);
  }
  if (!rewrite) return;
  void rewrite().then((result) => {
    if (!result || !plain.isConnected || (help.original && sameWording(result.text, help.original, originalLanguage))) return;
    plain.hidden = false;
    const sources = practiceRecapMessages[lang];
    const label = element('small', 'source-badge', result.source === 'on_device' ? sources.deviceSource : sources.cloudSource);
    label.dataset.source = result.source;
    plain.prepend(label);
    text.textContent = result.text;
    if (result.source === 'in_cloud' && result.sentText && result.sentInstruction) {
      plain.append(practiceRecapDisclosure(lang, result.sentText, result.sentInstruction));
    }
    onSource?.(result.source);
  }).catch(() => {});
}
