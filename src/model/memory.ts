import type { Dimension } from './loads';

export type MomentKind = 'addressed' | 'correctedFigure' | 'correctedDate' | 'correctedDetail' | 'figure' | 'date' | 'condition' | 'word' | 'name' | 'detail' | 'familiarWord';
// Only these fictional checkpoint descriptions can be kept with a practice memory.
export type PracticeDetail = 'tableTime' | 'cakeShopTime';
export function isPracticeDetail(value: unknown): value is PracticeDetail {
  return value === 'tableTime' || value === 'cakeShopTime';
}
const practiceDetails = new Map<string, PracticeDetail>([['e1-4', 'tableTime'], ['e3a-2', 'cakeShopTime']]);

export type AxisLoads = [number, number, number];
export interface SuccessMoment {
  kind: MomentKind;
  mode: 'alone' | 'help' | 'repair';
  practiceDetail?: PracticeDetail;
  value: number;
  loads: AxisLoads;
}
export interface ConversationMemory {
  id: string;
  startedAt: number;
  durationMs: number;
  practice: boolean;
  title?: string;
  note?: string;
  moments: SuccessMoment[];
  lines: number;
  outside: number;
}

export function momentAxes(slots: readonly {dimension: Dimension; load: number}[]): AxisLoads {
  const axes: AxisLoads = [0, 0, 0];
  for (const {dimension, load} of slots) {
    const axis = dimension === 'words' ? 0 : dimension === 'logic' || dimension === 'changes' ? 1 : 2;
    axes[axis] += load;
  }
  return axes;
}

export function comfortRadii(means: Record<Dimension | 'm', number>, tau: number): AxisLoads {
  const intercept = (delta: number) => Math.max(0.1, 1 + (Math.log((1 - tau) / tau) - means.m - delta) / 0.8);
  return [intercept(means.words), intercept((means.logic + means.changes) / 2), intercept((means.figures + means.pace) / 2)];
}

export function outsideComfort(loads: AxisLoads, radii: AxisLoads): boolean {
  return loads.reduce((sum, coordinate, i) => sum + coordinate / radii[i], 0) > 1;
}

export function successValue(alone: number, assisted: number, repair = false) {
  const p0 = Math.max(Number.EPSILON, Math.min(1, alone));
  const pa = repair ? p0 : Math.max(Number.EPSILON, Math.min(1, assisted));
  const share = repair ? 0.8 : p0 === 1 ? 1 : Math.max(0, Math.min(1, (1 - pa) / (1 - p0)));
  const surprise = -Math.log2(pa);
  return { share, surprise, value: share * surprise };
}

export interface MomentEvidence {
  alone: number;
  assisted: number;
  helped: boolean;
  loads: AxisLoads;
}

export function momentKind(slots: readonly {kind: string; correctedKind?: string}[]): MomentKind {
  const kinds = new Set(slots.map(({kind}) => kind));
  for (const slot of slots) if (slot.correctedKind) kinds.add(slot.correctedKind);
  const date = kinds.has('date') || kinds.has('time');
  if (kinds.has('correction')) return date ? 'correctedDate' : kinds.has('number') ? 'correctedFigure' : 'correctedDetail';
  if (date) return 'date';
  if (kinds.has('number')) return 'figure';
  if (kinds.has('condition') || kinds.has('negation')) return 'condition';
  if (kinds.has('word') || kinds.has('phrase')) return 'word';
  return kinds.has('name') ? 'name' : 'detail';
}

/** Keeps predictions made before the outcome. No line or answer text enters the memory. */
export class ConversationMoments {
  readonly #startedAt: number;
  readonly #practice: boolean;
  readonly #best: SuccessMoment[] = [];
  readonly #questions = new Map<string, {at: number; evidence: MomentEvidence}>();
  readonly #words = new Map<string, {rowId: string; evidence: MomentEvidence}>();
  readonly #opened = new Set<string>();
  readonly #predictions = new Map<string, MomentEvidence>();
  #lines = 0;
  #outside = 0;

  constructor(startedAt: number, practice: boolean) {
    this.#startedAt = startedAt;
    this.#practice = practice;
  }

  heard(outside: boolean): void {
    this.#lines++;
    if (outside) this.#outside++;
  }

  predict(ids: readonly string[], evidence: MomentEvidence, radii: AxisLoads): void {
    this.heard(outsideComfort(evidence.loads, radii));
    for (const id of ids) this.#predictions.set(id, evidence);
  }

  predicted(id: string): MomentEvidence | undefined {
    return this.#predictions.get(id);
  }

  success(kind: MomentKind, evidence: MomentEvidence, repair = false, practiceLineId?: string): void {
    const {value} = successValue(evidence.alone, evidence.assisted, repair);
    const practiceDetail = this.#practice && practiceLineId && practiceDetails.get(practiceLineId);
    this.#best.push({
      kind, mode: repair ? 'repair' : evidence.helped ? 'help' : 'alone', value, loads: [...evidence.loads],
      ...(practiceDetail ? { practiceDetail } : {}),
    });
    this.#best.sort((a, b) => b.value - a.value);
    this.#best.splice(3);
  }

  acknowledge(rowId: string, at: number, evidence: MomentEvidence): void {
    this.#questions.set(rowId, {at, evidence});
  }

  flush(at: number): void {
    for (const [id, question] of this.#questions) if (at - question.at >= 30_000) {
      this.success('addressed', question.evidence);
      this.#questions.delete(id);
    }
  }

  lost(rowId: string, at: number): void {
    this.flush(at);
    this.#questions.delete(rowId);
    for (const [id, word] of this.#words) if (word.rowId === rowId) this.#words.delete(id);
  }

  metLearningWord(id: string, rowId: string, evidence: MomentEvidence): void {
    if (!this.#opened.has(id) && !this.#words.has(id)) this.#words.set(id, {rowId, evidence});
  }

  openedWord(id: string): void {
    this.#opened.add(id);
    this.#words.delete(id);
  }

  finish(id: string, at: number): ConversationMemory {
    this.flush(at);
    for (const {evidence} of this.#words.values()) this.success('familiarWord', evidence);
    this.#words.clear();
    this.#questions.clear();
    this.#predictions.clear();
    return { id, startedAt: this.#startedAt, durationMs: Math.max(0, at - this.#startedAt), practice: this.#practice,
      moments: this.#best.map((item) => ({...item, loads: [...item.loads]})), lines: this.#lines, outside: this.#outside };
  }
}

export function memoryText(value: string | undefined, max: number): string | undefined {
  return value?.replace(/\s+/gu, ' ').trim().slice(0, max) || undefined;
}
