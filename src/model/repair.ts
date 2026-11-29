import { lookupTermById } from '../dict';
import type { Language } from '../i18n';
import { repairCopy } from '../i18n/repair';
import type { Slot } from './loads';
import { escapeRegExp } from '../rules/matching';

export type RepairSlot = Omit<Slot, 'kind'> & { kind: Slot['kind'] | 'what' };
export type RepairKind = 'offer' | 'restricted' | 'open';
export type RepairCounts = Partial<Record<RepairKind, { shown: number; confirmed: number }>>;
export interface SpokenRepair { kind: RepairKind; text: string }

/** Prefer the model's difficult slot. Pace and length have no value the listener could confirm. */
export function repairTarget(slots: readonly Slot[], likelyLost?: Slot): Slot | undefined {
  if (likelyLost && likelyLost.kind !== 'length' && likelyLost.kind !== 'speed') return likelyLost;
  return slots.find((part) => part.kind === 'correction') ?? slots.find((part) => part.kind === 'phrase') ??
    slots.find((part) => part.kind !== 'length' && part.kind !== 'speed') ?? likelyLost ?? slots[0];
}

const comparable = (value: string) => value.normalize('NFKC').toLowerCase().replaceAll('’', "'").replace(/\s+/gu, ' ').trim();

export function chooseRepair(part: RepairSlot | undefined, language: Language, recognized: string, trusted = true): SpokenRepair {
  const copy = repairCopy[language];
  const source = comparable(recognized);
  if (!/[\p{L}\p{N}]/u.test(source) || !part || part.kind === 'length' || part.kind === 'speed') {
    return { kind: 'open', text: copy.open };
  }
  if (part.kind === 'what') return { kind: 'restricted', text: copy.what };

  const candidate = (part.supersededBy || part.text).trim().replace(/[!?。！？、,;；:：]+$/u, '').trim();
  // In English a fragment of another word or figure is not evidence for a candidate.
  const boundary = language === 'en' ? '[\\p{L}\\p{N}]' : '\\p{N}';
  const matches = new RegExp('(?<!' + boundary + ')' + escapeRegExp(comparable(candidate)) + '(?!' + boundary + ')', 'u');
  const grounded = trusted && Boolean(candidate) && matches.test(source);
  const entry = part.termId ? lookupTermById(part.termId) : undefined;
  if (part.kind === 'phrase' || part.kind === 'word') {
    const offer = entry?.language === language ? entry.entry.offer : language === 'ja' ? entry?.entry.offerJa : undefined;
    if (grounded && offer) return { kind: 'offer', text: offer };
    return { kind: 'restricted', text: grounded ? copy.word.replace('{term}', () => candidate) : copy.whichWord };
  }
  if (grounded) {
    const template = part.kind === 'condition' || part.kind === 'negation' ? copy.scopedCondition : copy.candidate;
    return { kind: 'offer', text: template.replace(/\{(?:value|condition)\}/u, () => candidate) };
  }
  const requests = { name: copy.name, number: copy.number, date: copy.date, time: copy.time,
    correction: copy.corrected, condition: copy.whichCondition, negation: copy.whichCondition };
  return { kind: 'restricted', text: requests[part.kind] };
}
