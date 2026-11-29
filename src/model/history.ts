import { nextBacklog, type LabelSource, type ListenerContext, type ListenerObservation, type SlotLoad } from './listener';

const windowMs = 15_000;

export interface ListenerFrame {
  at: number;
  backlog: number;
  slots: readonly ListenerContext[];
}

interface Entry {
  frame: ListenerFrame;
  noPress: boolean;
}

/** Holds only numeric slot features in memory while the conversation is open. */
export class ListenerHistory {
  readonly #emit: (observation: ListenerObservation) => void;
  #recent: Entry[] = [];
  #rewind: ListenerFrame[] = [];
  #previous?: ListenerFrame;
  #previousLoad = 0;
  #timer?: ReturnType<typeof setTimeout>;
  #disposed = false;

  constructor(emit: (observation: ListenerObservation) => void) {
    this.#emit = emit;
  }

  heard(at: number, slots: readonly SlotLoad[], { silence = true }: { silence?: boolean } = {}): ListenerFrame {
    this.flush(at);
    const previous = this.#previous;
    const backlog = previous ? nextBacklog(previous.backlog, this.#previousLoad, at - previous.at) : 0;
    const frame: ListenerFrame = {
      at, backlog, slots: slots.map(({ dimension, load }) => ({ dimension, load, backlog })),
    };
    if (!this.#disposed) {
      this.#previous = frame;
      this.#previousLoad = slots.reduce((total, slot) => total + slot.load, 0);
      this.#recent.push({ frame, noPress: silence });
      this.#schedule();
    }
    return frame;
  }

  press(at: number): void {
    if (this.#disposed) return;
    this.closeRewind();
    this.flush(at);
    const entries = this.#recent.filter(({ frame }) => at >= frame.at);
    for (const entry of entries) entry.noPress = false;
    this.#rewind = entries.map(({ frame }) => frame);
    this.#schedule();
  }

  direct(frame: ListenerFrame, slot: SlotLoad & { kind?: string }, source: LabelSource, missed: boolean,
    { resolvesRewind = false } = {}): void {
    if (this.#disposed) return;
    const observed = frame.slots.find((candidate) => candidate.dimension === slot.dimension && candidate.load === slot.load);
    const explicitClause = source !== 'diagnostic' && slot.kind === 'what' && slot.dimension === 'words' && slot.load === 1;
    // Ordinary clauses have no added load until they receive an explicit loss label.
    const context = observed ?? (explicitClause ? { dimension: slot.dimension, load: slot.load, backlog: frame.backlog } : undefined);
    if (!context) return;
    if (source !== 'diagnostic') {
      const entry = this.#recent.find((candidate) => candidate.frame === frame);
      if (entry) entry.noPress = false;
      if (resolvesRewind || this.#rewind.includes(frame)) this.#rewind = [];
      this.#schedule();
    }
    this.#emit({ type: source, slot: context, missed });
  }

  closeRewind(): void {
    const frames = this.#rewind;
    this.#rewind = [];
    const slots = frames.flatMap((frame) => frame.slots);
    if (slots.length) this.#emit({ type: 'rewind', slots });
  }

  flush(at: number): void {
    const expired = this.#recent.filter(({ frame }) => at > frame.at + windowMs);
    this.#recent = this.#recent.filter(({ frame }) => at <= frame.at + windowMs);
    for (const { frame, noPress } of expired) {
      if (noPress && frame.slots.length) this.#emit({ type: 'silence', slots: frame.slots });
    }
    this.#schedule();
  }

  discardObservations(): void {
    this.#recent = [];
    this.#rewind = [];
    this.#previous = undefined;
    this.#previousLoad = 0;
    clearTimeout(this.#timer);
  }

  dispose(at = Date.now()): void {
    if (this.#disposed) return;
    this.closeRewind();
    this.flush(at);
    this.#disposed = true;
    this.discardObservations();
  }

  #schedule(): void {
    clearTimeout(this.#timer);
    const first = this.#recent.find(({ frame, noPress }) => noPress && frame.slots.length);
    if (!first || this.#disposed) return;
    // Both endpoints of an explicit rewind window are included.
    this.#timer = setTimeout(() => this.flush(Date.now()), Math.max(0, first.frame.at + windowMs + 1 - Date.now()));
  }
}
