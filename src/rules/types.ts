export type Language = 'en' | 'ja';

export const PIN_KINDS = [
  'request', 'deadline', 'number', 'name', 'condition', 'correction', 'question_to_me',
] as const;
export type PinKind = (typeof PIN_KINDS)[number];

export interface Pin {
  kind: PinKind;
  evidence: string;
  confidence: number;
  who?: string;
  what?: string;
  due?: string;
  dueText?: string;
  /** Normalized clock time and original spelling. An unspecified AM/PM stays unspecified in the words. */
  clock?: string;
  clockText?: string;
  numbers?: number[];
  negated?: boolean;
  negationText?: string;
  condition?: string;
  uncertain?: boolean;
  /** Prior spoken value in a paired correction. */
  previous?: string;
  previousSlot?: 'due' | 'clock' | 'numbers' | 'who' | 'condition' | 'what';
  correctionAcrossSentences?: boolean;
}

export interface RuleContext {
  now?: Date;
  ownName?: string;
  registeredNames?: readonly string[];
}

export type Speaker = 'me' | 'remote';

export interface LedgerPin extends Pin {
  id: string;
  at: number;
  speaker?: Speaker;
  revisedAt?: number;
  /** Rule-adjusted display text. Evidence stays as originally spoken. */
  displayText?: string;
  /** Literal form of the current quantities when recoverable from source. */
  numberText?: string;
}

export interface NameMatch {
  evidence: string;
  offset: number;
  own: boolean;
}

export interface ClockMatch {
  value: string;
  evidence: string;
  index: number;
  explicitPeriod?: boolean;
}

export interface CorrectionCue {
  offset: number;
  end: number;
  replacement: boolean;
  clock?: boolean;
  current?: string;
  previous?: string;
  explicit?: boolean;
}

export interface ConditionMatch {
  clause: string;
  negated: boolean;
  predicate?: string;
  negationText?: string;
}

export interface LanguageRules {
  names(text: string, context: RuleContext): NameMatch[];
  request(text: string, names: NameMatch[], dueText?: string): string | undefined;
  requestNegation?(text: string): string | undefined;
  replacementTask(text: string): string | undefined;
  isDeadline(text: string, dueText: string, hasRequest: boolean): boolean;
  isQuestion(text: string): boolean;
  isOpenQuestion(text: string): boolean;
  condition(text: string, hasRequest?: boolean): ConditionMatch | undefined;
  correction(text: string, context?: RuleContext): CorrectionCue | undefined;
  removeTimes(text: string): string;
  removeReferences(text: string): string;
}
