import type { RepairCounts, RepairKind } from '../model/repair';
import { applyPins, extractClockTimes, extractDate, extractPins, groupEnglishRepairs, type Language, type LedgerPin, type Pin, type RuleContext } from '../rules';
import { escapeRegExp } from '../rules/matching';

const WINDOW_MS = 30_000;
const ASSIST_BELOW = 0.6;
type InferenceSource = 'on_device' | 'in_cloud';

export interface TranscriptLine {
  at: number;
  text: string;
  speaker?: 'me' | 'remote';
  uncertain?: boolean;
}

export interface MeetingPin extends LedgerPin {
  firstSaid?: string;
  inferenceSource?: InferenceSource;
}

interface RewindRow extends TranscriptLine {
  pin?: LedgerPin;
}

export interface RewindSnapshot {
  from: number;
  to: number;
  lines: readonly TranscriptLine[];
  originals: readonly TranscriptLine[];
  source: 'rules' | InferenceSource;
  intent?: 'pass' | 'fail';
}

export interface MeetingSnapshot {
  startedAt: number;
  endedAt: number;
  repairCounts?: RepairCounts;
  pins: MeetingPin[];
  transcript?: TranscriptLine[];
}

export interface MeetingOptions {
  mode?: 'meeting' | 'demo';
  ownName?: string;
  registeredNames?: readonly string[];
  keepTranscript?: boolean;
  now?: () => number;
  onChange?: () => void;
  onHeard?: (line: TranscriptLine, pins: readonly Pin[], affectedRows: readonly string[]) => void;
  enhancePins?: (line: TranscriptLine, index: number) => Promise<{
    pins: readonly Pin[];
    source: InferenceSource;
  } | null>;
  enhanceRewind?: (originals: readonly TranscriptLine[]) => Promise<{
    lines: readonly string[];
    source: InferenceSource;
  } | { intent: 'fail' } | null>;
}

interface EnhancedPin {
  base: LedgerPin;
  display: MeetingPin;
  original: string;
}

/** Only assign a future action when the registered name is its explicit subject. */
export function namedCommitment(text: string, who: string, lang: Language): string | undefined {
  if (/[?？]$/u.test(text.trim())) return undefined;
  const name = escapeRegExp(who);
  const pattern = lang === 'ja'
    ? new RegExp('^' + name + '(?:さん)?(?:が|は)(.+(?:予定です|つもりです|担当します|手配します|予約します|引き受けます|買ってきます|持っていきます|注文します|確認します|共有します))[。！]?$', 'u')
    : new RegExp('^' + name + "(?: will |['’]ll | is going to )(.+?)[.!]?$", 'iu');
  const action = pattern.exec(text.trim())?.[1];
  return action ? action.charAt(0).toLocaleUpperCase() + action.slice(1) : undefined;
}

function sentences(text: string): string[] {
  return text.split(/(?<=\b[aApP]\.[mM]\.)[ \t]+(?=\p{Lu})/u)
    .flatMap((part) => part.split(/(?<=[?!。！？；;])\s*|(?<!\b(?:Mr|Ms|Mrs|Dr|Prof|St|e\.g|i\.e|[ap]\.m)\.)(?<=\.)[ \t]+|\n+/iu))
    .map((sentence) => sentence.trim()).filter(Boolean);
}

function ideas(text: string, lang: Language): string[] {
  const transition = lang === 'ja'
    ? /(?=その後|それから|次に|また[、, ]|あ[、, ]*やっぱり)/u
    : /\s+(?=(?:and then|then|also|and please)\s)/iu;
  return sentences(text).flatMap((sentence) => sentence.split(transition).map((part) => part.trim()).filter(Boolean));
}

/** Keep a spoken time or date even when it was announced without a request or a deadline. */
function meetingSignals(sentence: string, lang: Language, context: RuleContext): Pin[] {
  const signals = extractPins(sentence, lang, context).map((pin) => {
    // Clause splitting may treat the last dot in a spoken clock abbreviation as sentence punctuation.
    const clock = pin.clockText;
    if (!clock || !/[ap]\.m$/iu.test(clock) || !sentence.toLowerCase().includes(clock.toLowerCase() + '.')) return pin;
    const literal = clock + '.';
    return { ...pin, clockText: literal, ...(pin.dueText === clock && { dueText: literal }) };
  });
  if (signals.some((pin) => pin.clock || pin.due || pin.kind === 'correction')) return signals;
  const clock = extractClockTimes(sentence, lang)[0];
  const date = extractDate(sentence, lang, context.now);
  if (!clock && !date) return signals;
  const timing = { ...(clock && { clock: clock.value, clockText: clock.evidence }),
    ...(date && { due: date.value, dueText: date.evidence }) };
  if (signals.length) return signals.map((pin) => ({ ...pin, ...timing }));
  // This is a figure, not a new commitment. Keep only the literal time/date as pin evidence.
  const evidence = [date?.evidence, clock?.evidence].filter(Boolean).join(' ');
  return [{ kind: 'number', ...timing, evidence, confidence: 1 }];
}

function withText(line: TranscriptLine, text: string): TranscriptLine {
  return { ...line, text };
}

function represents(row: LedgerPin, atomic: Pin): boolean {
  if (row.kind === atomic.kind && row.evidence === atomic.evidence) return true;
  switch (atomic.kind) {
    case 'deadline': return atomic.due !== undefined && row.due === atomic.due;
    case 'name': return atomic.who !== undefined && (row.who === atomic.who ||
      (row.kind === 'name' && row.displayText?.includes(atomic.evidence) === true));
    case 'number': return Boolean(atomic.numbers?.length && atomic.numbers.every((value) => row.numbers?.includes(value)));
    case 'condition': return atomic.condition !== undefined && row.condition === atomic.condition && row.negated === atomic.negated;
    case 'request': return atomic.what !== undefined && row.what === atomic.what;
    default: return false;
  }
}

export class MeetingSession {
  readonly startedAt: number;
  readonly #language: Language;
  readonly #options: MeetingOptions;
  readonly #clock: () => number;
  readonly #recent: TranscriptLine[] = [];
  readonly #kept: TranscriptLine[] | undefined;
  readonly #firstChanges = new Map<string, Map<NonNullable<Pin['previousSlot']>, string>>();
  readonly #adjusted = new Map<string, EnhancedPin>();
  #ledger: LedgerPin[] = [];
  #count = 0;
  #unheard = false;
  #repairs: RepairCounts = {};
  #snapshot: MeetingSnapshot | undefined;

  constructor(lang: Language, options: MeetingOptions = {}) {
    this.#language = lang;
    this.#options = options;
    this.#clock = options.now ?? Date.now;
    this.startedAt = this.#clock();
    this.#kept = options.keepTranscript ? [] : undefined;
  }

  get pins(): readonly MeetingPin[] {
    if (this.#snapshot) return this.#snapshot.pins;
    return this.#ledger.map((pin) => {
      const display = this.#adjusted.get(pin.id)?.display ?? pin;
      const firstSaid = pin.previousSlot && this.#firstChanges.get(pin.id)?.get(pin.previousSlot);
      return firstSaid && firstSaid !== pin.previous ? { ...display, firstSaid } : display;
    });
  }

  get recentLines(): readonly TranscriptLine[] {
    this.#prune(this.#clock());
    return this.#recent;
  }

  get latest(): TranscriptLine | undefined {
    this.#prune(this.#clock());
    return this.#recent.at(-1);
  }

  get source(): RewindSnapshot['source'] {
    return [...this.#adjusted.values()].at(-1)?.display.inferenceSource ?? 'rules';
  }

  originalForPin(id: string): string | undefined {
    return this.#adjusted.get(id)?.original;
  }

  get unheard(): boolean { return this.#unheard; }

  markUnheard(): void {
    if (this.#snapshot) return;
    this.#unheard = true;
    this.#options.onChange?.();
  }

  countRepair(kind: RepairKind, confirmed: boolean): void {
    if (this.#snapshot) return;
    const count = this.#repairs[kind] ?? { shown: 0, confirmed: 0 };
    if (confirmed) {
      if (count.confirmed >= count.shown) return;
      count.confirmed++;
    } else count.shown++;
    this.#repairs[kind] = count;
  }

  clearRepairCounts(): void { this.#repairs = {}; }

  ingest(text: string, speaker?: TranscriptLine['speaker'], uncertain = false): void {
    if (this.#snapshot || !text.trim()) return;
    const at = this.#clock();
    const line: TranscriptLine = { at, text: text.trim(), ...(speaker ? { speaker } : {}) };
    this.#unheard = false;
    this.#recent.push(uncertain ? { ...line, uncertain: true } : line);
    this.#kept?.push(line);
    this.#prune(at);

    const context: RuleContext = {
      now: new Date(at),
      ...(this.#options.ownName ? { ownName: this.#options.ownName } : {}),
      ...(this.#options.registeredNames ? { registeredNames: this.#options.registeredNames } : {}),
    };
    const demo = this.#options.mode === 'demo';
    const allSignals: Pin[] = [];
    const affectedRows = new Set<string>();
    const split = demo ? [line.text] : sentences(line.text);
    const messages = !demo && this.#language === 'en' ? groupEnglishRepairs(line.text, split, context) : split;
    for (const sentence of messages) {
      const index = this.#count++;
      const pins = meetingSignals(sentence, this.#language, context);
      allSignals.push(...pins);
      const previous = this.#ledger;
      const previousCount = previous.length;
      this.#ledger = applyPins(this.#ledger, pins, at, speaker, { text: sentence, lang: this.#language });
      const current = new Set(this.#ledger);
      for (const [id, adjustment] of this.#adjusted) {
        if (!current.has(adjustment.base)) this.#adjusted.delete(id);
      }
      // Corrections revise a past row in place. The current sentence's new row, if any, is appended.
      const newRow = this.#ledger[previousCount];
      const added = newRow ? { ...newRow, id: `${at}:${index}:0` } : undefined;
      if (added) {
        if (added.kind === 'name' && added.who) {
          const commitment = namedCommitment(sentence, added.who, this.#language);
          if (commitment) added.what = commitment;
        }
        this.#ledger[previousCount] = added;
      }
      for (let i = 0; i < this.#ledger.length; i++) {
        const row = this.#ledger[i];
        if (row === previous[i]) continue;
        affectedRows.add(row.id);
        if (row.previous && row.previousSlot) {
          const first = this.#firstChanges.get(row.id) ?? new Map();
          if (!first.has(row.previousSlot)) first.set(row.previousSlot, row.previous);
          this.#firstChanges.set(row.id, first);
        }
      }
      // A demo uses one fictional prompt. Ordinary meetings only ask about weak rule results.
      if (added && (demo ? index === 0 : pins.some((pin) => pin.confidence < ASSIST_BELOW))) {
        void this.#enhance(withText(line, sentence), index, added, pins);
      }
    }
    this.#options.onHeard?.(line, allSignals, [...affectedRows]);
    this.#options.onChange?.();
  }

  removePin(id: string): (() => void) | undefined {
    if (this.#snapshot) return undefined;
    const index = this.#ledger.findIndex((pin) => pin.id === id);
    if (index < 0) return undefined;
    const [removed] = this.#ledger.splice(index, 1);
    const adjustment = this.#adjusted.get(id);
    this.#adjusted.delete(id);
    this.#options.onChange?.();
    let restored = false;
    return () => {
      if (restored || this.#snapshot) return;
      restored = true;
      const sequence = Number(id.split(':')[1]);
      const next = this.#ledger.findIndex((pin) => pin.at > removed.at ||
        (pin.at === removed.at && Number(pin.id.split(':')[1]) > sequence));
      this.#ledger.splice(next < 0 ? this.#ledger.length : next, 0, removed);
      if (adjustment) this.#adjusted.set(id, adjustment);
      this.#options.onChange?.();
    };
  }

  rewind(): RewindSnapshot {
    const to = this.#clock();
    this.#prune(to);
    const originals = this.#recent.map((line) => ({ ...line }));
    return {
      from: Math.max(this.startedAt, to - WINDOW_MS),
      to,
      originals,
      lines: originals.flatMap((line) => ideas(line.text, this.#language).map((text) => withText(line, text))),
      source: 'rules',
    };
  }

  /** Applies the ledger marks to each rewind line while keeping the lines and their order of capture. */
  rewindRows(snapshot: RewindSnapshot): RewindRow[] {
    let ledger: LedgerPin[] = [];
    const rows = snapshot.lines.map((line): RewindRow => {
      const context: RuleContext = {
        now: new Date(line.at),
        ownName: this.#options.ownName,
        registeredNames: this.#options.registeredNames,
      };
      const signals = meetingSignals(line.text, this.#language, context);
      const next = applyPins(ledger, signals, line.at, line.speaker, { text: line.text, lang: this.#language });
      const changed = next.find((pin, rank) => pin !== ledger[rank]);
      const revision = changed && next.length === ledger.length
        ? signals.findLast((signal) => signal.kind === 'correction') : undefined;
      ledger = next;
      if (!changed) return line;
      const pin = revision ? {
        ...revision, id: changed.id, at: line.at, previous: changed.previous,
        previousSlot: changed.previousSlot, due: changed.due,
      } : changed;
      return { ...line, pin };
    });
    return rows.reverse();
  }

  async enhanceRewind(snapshot: RewindSnapshot): Promise<RewindSnapshot> {
    if (this.#snapshot || snapshot.originals.length === 0 || !this.#options.enhanceRewind) return snapshot;
    try {
      const enhanced = await this.#options.enhanceRewind(snapshot.originals);
      if (this.#snapshot || !enhanced) return snapshot;
      if ('intent' in enhanced || enhanced.source !== 'on_device') return { ...snapshot, intent: 'fail' };
      return {
        ...snapshot,
        lines: enhanced.lines.map((text, index) => {
          const alignedLine = enhanced.lines.length === snapshot.lines.length ? snapshot.lines[index] : undefined;
          return alignedLine ? withText(alignedLine, text) : { at: snapshot.to, text };
        }),
        source: enhanced.source,
        intent: 'pass',
      };
    } catch {
      return snapshot;
    }
  }

  stop(): MeetingSnapshot {
    if (this.#snapshot) return this.#snapshot;
    const snapshot = {
      startedAt: this.startedAt,
      endedAt: this.#clock(),
      pins: [...this.pins],
      ...(Object.keys(this.#repairs).length ? { repairCounts: this.#repairs } : {}),
      ...(this.#kept ? { transcript: this.#kept.splice(0) } : {}),
    };
    this.#recent.length = 0;
    this.#firstChanges.clear();
    this.#adjusted.clear();
    this.#snapshot = snapshot;
    return snapshot;
  }

  #prune(now: number): void {
    while (this.#recent[0] && this.#recent[0].at < now - WINDOW_MS) this.#recent.shift();
  }

  async #enhance(line: TranscriptLine, index: number, base: LedgerPin, atomic: readonly Pin[]): Promise<void> {
    if (!this.#options.enhancePins) return;
    try {
      const result = await this.#options.enhancePins(line, index);
      if (!result || !this.#ledger.includes(base) || this.#snapshot ||
          (this.#options.mode !== 'demo' && result.source !== 'on_device')) return;
      const corroborated = atomic.some((pin) => represents(base, pin) && result.pins.some((verified) =>
        verified.kind === pin.kind && verified.evidence === pin.evidence));
      if (!corroborated) return;
      this.#adjusted.set(base.id, {
        base,
        display: { ...base, inferenceSource: result.source },
        original: line.text,
      });
      this.#options.onChange?.();
    } catch {
      // Rule results were already published, and model errors may contain input.
    }
  }
}
