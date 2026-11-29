import { japaneseSmallWords } from '../i18n/small-words';
import type { Language } from '../rules';

/**
 * "What was that word?" Speech recognition gives no time for each word, so the screen records when each word first
 * appeared on this device. Pressing the button looks back over the last few seconds for words the listener may have
 * lost. The times are the recogniser's, which run a little behind the voice, so the window is wide and the listener
 * picks the word; nothing is guessed about the speaker. Held in memory for a short while only, never stored and never
 * sent anywhere (AGENTS rules 1, 4 and 20).
 */
export interface HeardWord {
  word: string;
  /** When the word first appeared on this screen, in milliseconds on the page clock. */
  at: number;
}

/** How far back a press looks, and how recent a word must be to count: a word that appeared at the instant of the press was not the cause. */
export const LOOK_BACK_MS = 6000;
export const TOO_FRESH_MS = 250;
/** Words older than this are forgotten, so the buffer stays short and nothing builds up. */
const FORGET_MS = 30000;
export const MAX_CANDIDATES = 8;

const stop: Record<Language, ReadonlySet<string>> = {
  en: new Set(['a', 'an', 'the', 'and', 'or', 'but', 'so', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'by', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'it', 'its', 'this', 'that', 'these', 'those', 'i', 'you', 'we', 'they', 'he', 'she', 'my', 'your', 'our', 'their', 'me', 'us', 'them', 'do', 'does', 'did', 'have', 'has', 'had', 'will', 'would', 'can', 'could', 'if', 'then', 'there', 'here', 'just', 'before', 'after', 'next', 'about', 'from', 'into', 'than', 'when', 'what', 'which', 'who', 'how', 'why', 'where', 'also', 'very', 'more', 'some', 'any', 'all', 'please', 'um', 'uh', 'yeah', 'okay', 'ok', 'not', 'no', 'yes']),
  ja: japaneseSmallWords,
};

function segment(text: string, lang: Language): string[] {
  const words: string[] = [];
  const segmenter = new Intl.Segmenter(lang === 'ja' ? 'ja' : 'en', { granularity: 'word' });
  for (const part of segmenter.segment(text)) if (part.isWordLike) words.push(part.segment);
  return words;
}

const norm = (word: string): string => word.normalize('NFKC').toLowerCase();

export class RecentWords {
  private settled: HeardWord[] = [];
  private current: HeardWord[] = [];

  constructor(private readonly lang: Language) {}

  /** The words of a partial result. A word already shown keeps its first time; a revised one is timed again. */
  partial(text: string, now: number): void {
    const words = segment(text, this.lang);
    this.current = words.map((word, index) => {
      const before = this.current[index];
      return before && norm(before.word) === norm(word) ? before : { word, at: now };
    });
  }

  /**
   * The words of a final result replace the partial ones. A word the listener already saw keeps its time; the others
   * are timed now, because that is when they appeared.
   */
  final(text: string, now: number): void {
    this.partial(text, now);
    this.settled.push(...this.current);
    this.current = [];
    this.forget(now);
  }

  /** Words to offer, newest first, without small words, numbers (those are already kept) or repeats. */
  candidates(now: number): readonly string[] {
    this.forget(now);
    const seen = new Set<string>();
    const found: string[] = [];
    const words = [...this.settled, ...this.current].reverse();
    for (const { word, at } of words) {
      const age = now - at;
      if (age > LOOK_BACK_MS || age < TOO_FRESH_MS) continue;
      const key = norm(word);
      if (seen.has(key) || stop[this.lang].has(key) || /^[\d.,:]+$/u.test(key) || key.length < 2) continue;
      seen.add(key);
      found.push(word);
      if (found.length >= MAX_CANDIDATES) break;
    }
    return found;
  }

  private forget(now: number): void {
    this.settled = this.settled.filter(({ at }) => now - at <= FORGET_MS);
  }

  clear(): void { this.settled = []; this.current = []; }
}
