import type { MeetingPin } from '../meeting';
import type { MeetingRecord } from '../store';
import { withoutJapaneseHonorific } from '../rules/ja/names';
import { lineStakes } from './help';

/**
 * Bring one back (docs/MEMORY.md section 6): speech is transient, so a task said once is easy to lose.
 * Picks at most one open task of the user's whose date is near, scored like Generative Agents'
 * retrieval (importance x relevance x recency) with fixed weights and no model.
 */
export interface Recall {
  record: MeetingRecord;
  pin: MeetingPin;
  days: number;
}

const TASK_KINDS = new Set(['request', 'question_to_me', 'deadline']);
const DAY = 86_400_000;
/** Recency decays per hour since the conversation ended (Park et al. 2023 use 0.995). */
const HOURLY_DECAY = 0.995;

function localDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

function dayOf(iso: string): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(iso);
  return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : undefined;
}

function comparable(name?: string): string {
  return withoutJapaneseHonorific((name ?? '').normalize('NFKC').trim()).replace(/^(?:mr|mrs|ms|dr)\.?\s+/iu, '').toLowerCase();
}

export function pickRecall(records: readonly MeetingRecord[], ownName: string, now = new Date()): Recall | undefined {
  const today = localDay(now);
  const own = comparable(ownName);
  let best: (Recall & { score: number }) | undefined;
  for (const record of records) {
    const checked = new Set(record.checkedPinIds);
    for (const pin of record.pins) {
      if (!TASK_KINDS.has(pin.kind) || !pin.due || checked.has(pin.id)) continue;
      const mine = pin.kind === 'question_to_me' || !pin.who || (own !== '' && comparable(pin.who) === own);
      if (!mine) continue;
      const due = dayOf(pin.due);
      if (due === undefined) continue;
      const days = Math.round((due - today) / DAY);
      if (days < -1 || days > 3) continue;
      const relevance = 1 / (1 + Math.max(0, days));
      const hours = Math.max(0, (now.getTime() - record.endedAt) / 3_600_000);
      const score = lineStakes([pin], ownName) * relevance * HOURLY_DECAY ** hours;
      if (!best || score > best.score) best = { record, pin, days, score };
    }
  }
  return best && { record: best.record, pin: best.pin, days: best.days };
}
