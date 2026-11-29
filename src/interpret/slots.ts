/**
 * Watch mode shows a few items in places that do not move. A list that grows from the top pushes everything down each
 * time something new is said, and the eye has to find the item again. Here each item keeps its place until it drops
 * out of the newest few; a new item takes a free place, so what is already read stays where it was read.
 * Pure and in memory: nothing here is stored (AGENTS rule 20).
 */
export interface Slotted {
  /** Said and unsaid parts of one item. Two items with the same kind and one `keep` inside the other are one thing. */
  kind: string;
  keep: string;
  /** Still being said: the final words may replace it. */
  now?: boolean;
  /** When it was said, so items new at the same moment are placed in the order they were said. Higher is later. */
  order?: number;
}

export const MIN_SLOTS = 3;
export const MAX_SLOTS = 5;
export const DEFAULT_SLOTS = 4;

export function clampSlots(count: number | undefined): number {
  return Math.min(MAX_SLOTS, Math.max(MIN_SLOTS, Math.round(count ?? DEFAULT_SLOTS)));
}

const norm = (text: string): string => text.normalize('NFKC').toLowerCase().trim();

/** The same thing, as it grows while being said: "Friday" becomes "Friday at 3 pm". */
function sameThing(a: Slotted, b: Slotted): boolean {
  if (a.kind !== b.kind) return false;
  const [x, y] = [norm(a.keep), norm(b.keep)];
  return x === y || x.includes(y) || y.includes(x);
}

export class Slots<T extends Slotted> {
  private places: (T | undefined)[];

  constructor(private size: number) {
    this.places = Array.from({ length: clampSlots(size) });
    this.size = clampSlots(size);
  }

  get count(): number { return this.size; }

  /** Changes how many places there are. Items that no longer fit are dropped, the oldest-placed (lowest) first. */
  resize(size: number): void {
    const next = clampSlots(size);
    if (next === this.size) return;
    const kept = this.places.filter((item): item is T => Boolean(item));
    this.size = next;
    this.places = Array.from({ length: next });
    kept.slice(-next).forEach((item, index) => { this.places[index] = item; });
  }

  /**
   * `wanted` is every item to show, newest first. Only the newest `count` are shown. An item already on screen keeps
   * its place (its object is refreshed, so a dimmed item becomes firm in the same place); a word that was still being
   * said and has grown takes over the place of its earlier self; the rest take free places in order.
   */
  update(wanted: readonly T[]): readonly (T | undefined)[] {
    const top: T[] = [];
    for (const item of wanted) {
      if (top.length >= this.size) break;
      if (!top.some((other) => other.kind === item.kind && norm(other.keep) === norm(item.keep))) top.push(item);
    }
    const left = new Set(top);
    const next: (T | undefined)[] = Array.from({ length: this.size });
    // 1. An item that is still wanted stays in its place.
    this.places.forEach((old, index) => {
      if (!old) return;
      const match = [...left].find((item) => item.kind === old.kind && norm(item.keep) === norm(old.keep));
      if (match) { next[index] = match; left.delete(match); }
    });
    // 2. A dimmed item that has grown, or been settled, takes over its earlier place.
    this.places.forEach((old, index) => {
      if (!old || next[index]) return;
      const match = [...left].find((item) => old.now && sameThing(old, item));
      if (match) { next[index] = match; left.delete(match); }
    });
    // 3. What is new takes the free places in the order it was said, so the newest ends up last. Without a time,
    // `wanted` is newest first and the later in the list, the earlier it was said.
    const rank = (item: T) => item.order ?? -top.indexOf(item);
    const fresh = top.filter((item) => left.has(item)).sort((a, b) => rank(a) - rank(b));
    for (const item of fresh) {
      const free = next.findIndex((place) => !place);
      if (free >= 0) next[free] = item;
    }
    this.places = next;
    return next;
  }

  items(): readonly (T | undefined)[] { return this.places; }

  clear(): void { this.places = Array.from({ length: this.size }); }
}
