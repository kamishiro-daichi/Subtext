import type { ListenerFrame } from '../model/history';
import type { Slot } from '../model/loads';
import type { Pin } from '../rules';
import type { TwinAskLine, TwinLine } from './index';
import { recentTwinLines } from './index';

export interface LoadedLine {
  frame: ListenerFrame;
  slots: readonly Slot[];
  text?: string;
  pins?: readonly Pin[];
}

interface HeardLine {
  loaded?: LoadedLine;
  line: TwinLine;
  flagged: boolean;
  asked: boolean;
  exposed: boolean;
}

/** Ephemeral attribution for this session. Only aggregated events go into IndexedDB. */
export class ListeningHistory {
  readonly #rows = new Map<string, HeardLine[]>();
  #recent: HeardLine[] = [];

  hear(line: TwinLine, rows: readonly string[], flagged: boolean, exposed: boolean, loaded?: LoadedLine): void {
    const item = { line, flagged, asked: false, exposed, loaded };
    this.#recent = this.#recent.filter(({ line: previous }) => previous.at >= line.at - 30_000);
    this.#recent.push(item);
    for (const row of rows) {
      const items = this.#rows.get(row) ?? [];
      items.push(item);
      this.#rows.set(row, items);
    }
  }

  forRow(id: string): readonly TwinLine[] {
    return (this.#rows.get(id) ?? []).map(({ line }) => line);
  }

  modelForRow(id: string): readonly LoadedLine[] {
    return (this.#rows.get(id) ?? []).flatMap(({ loaded }) => loaded ? [loaded] : []);
  }

  modelAt(at: number, text?: string): LoadedLine | undefined {
    if (text) {
      const exact = this.#recent.findLast(({ line, loaded }) => line.at === at && loaded?.text === text)?.loaded;
      if (exact) return exact;
    }
    return this.#recent.findLast(({ line, loaded }) => line.at === at && (!text || loaded?.text?.includes(text)))?.loaded;
  }

  askedAbout(id: string): boolean {
    return this.#rows.get(id)?.some((item) => item.asked) ?? false;
  }

  rewind(at: number, expose: (line: TwinLine, flagged: boolean) => boolean): TwinAskLine[] {
    const recent = new Set(recentTwinLines(this.#recent.map(({ line }) => line), at));
    return this.#recent.filter(({ line }) => recent.has(line)).map((item) => this.#ask(item, expose));
  }

  open(id: string, expose: (line: TwinLine, flagged: boolean) => boolean): TwinAskLine | undefined {
    const item = this.#rows.get(id)?.at(-1);
    return item && this.#ask(item, expose);
  }

  #ask(item: HeardLine, expose: (line: TwinLine, flagged: boolean) => boolean): TwinAskLine {
    if (!item.exposed) {
      item.flagged = expose(item.line, item.flagged);
      item.exposed = true;
    }
    const firstAsk = !item.asked;
    item.asked = true;
    return { ...item.line, flagged: item.flagged, firstAsk };
  }
}
