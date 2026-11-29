import { lookupTermById, lookupTerm } from '../dict';
import type { Language, LedgerPin } from '../rules';
import type { HelpDecision } from '../model/help';
import type { SlotKind } from '../model/loads';
import { predictUnknown, type TwinReason, type TwinState } from './index';
import type { ListeningHistory } from './session';

export type RecordReason = TwinReason | { kind: 'slot'; slot: SlotKind; termId?: string };

export interface RecordAdvice {
  missed: { id: string; reasons: RecordReason[] }[];
  words: string[];
}

export function recordAdvice(twin: TwinState, history: ListeningHistory, pins: readonly LedgerPin[],
  terms: readonly string[], language: Language, decisionFor: (id: string) => HelpDecision | undefined): RecordAdvice | undefined {
  if (!twin.enabled) return;
  const missed = pins.flatMap((pin) => {
    if (history.askedAbout(pin.id)) return [];
    const decision = decisionFor(pin.id);
    const slot = decision?.likelyLost;
    if (!decision?.level || !slot) return [];
    const termId = slot.termId && lookupTermById(slot.termId) ? slot.termId : undefined;
    const reason: RecordReason = { kind: 'slot', slot: slot.kind, ...(termId ? { termId } : {}) };
    return [{ id: pin.id, reasons: [reason] }];
  });
  const words = terms.flatMap((term) => {
    const entry = lookupTerm(term, language);
    if (!entry || (!predictUnknown(twin, entry.id, entry.level) && twin.words[entry.id]?.state !== 'learning')) return [];
    return [entry.id];
  });
  return { missed, words };
}

export function recordWords(advice?: RecordAdvice): string[] {
  return (advice?.words ?? []).flatMap((id) => lookupTermById(id)?.entry.term ?? []);
}
