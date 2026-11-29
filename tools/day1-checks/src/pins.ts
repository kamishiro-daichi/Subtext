// The pin schema and the 10 fixed Japanese test sentences (fictional, no real people).

export const KINDS = [
  'request',
  'deadline',
  'number',
  'name',
  'condition',
  'correction',
  'question_to_me',
] as const;

export type Kind = (typeof KINDS)[number];

/** Plain JSON Schema for Chrome's Prompt API `responseConstraint`. */
export const PIN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    pins: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: [...KINDS] },
          who: { type: 'string' },
          what: { type: 'string' },
          due: { type: 'string' },
          evidence: { type: 'string' },
        },
        required: ['kind', 'evidence'],
      },
    },
  },
  required: ['pins'],
} as const;

export const SYSTEM_PROMPT = [
  'You extract "pins" from ONE sentence spoken in a work meeting.',
  'Kinds: request, deadline, number, name, condition, correction, question_to_me.',
  'The listener (the user) is named 鈴木. Use question_to_me only when the sentence asks 鈴木 something.',
  'For every pin, "evidence" must be copied character for character from the sentence.',
  'Do not guess. If nothing applies, return {"pins": []}. Return JSON only.',
].join('\n');

export interface TestSentence {
  text: string;
  expected: Kind[];
}

export const TEST_SENTENCES: TestSentence[] = [
  { text: '見積もりの件、来週金曜までに田中さんお願いできますか。', expected: ['request', 'deadline', 'name'] },
  { text: 'あ、やっぱり木曜でお願いします。', expected: ['correction'] },
  { text: '予算の上限は四百万円です。', expected: ['number'] },
  { text: '法務が承認した場合だけ契約します。', expected: ['condition'] },
  { text: '鈴木さん、APIの上限を確認してもらえますか？', expected: ['question_to_me', 'request', 'name'] },
  { text: '今日の会議は以上です。', expected: [] },
  { text: '納期は月末ではなく来月の十日です。', expected: ['correction', 'deadline'] },
  { text: '佐藤さんにはレビューをお願いしたいです。', expected: ['request', 'name'] },
  { text: '三割くらい遅れていますが、問題はありません。', expected: ['number'] },
  { text: '明日の十五時までに資料を共有してください。', expected: ['request', 'deadline'] },
];

export interface Evaluation {
  validJson: boolean;
  grounded: boolean;
  kinds: string[];
}

/** Checks the shape, and that every evidence string really appears in the sentence. */
export function evaluate(raw: string, sentence: string): Evaluation {
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { validJson: false, grounded: false, kinds: [] };
  }
  const pins = Array.isArray(parsed?.pins) ? parsed.pins : null;
  if (!pins) return { validJson: false, grounded: false, kinds: [] };
  const shapeOk = pins.every(
    (p: any) => p && (KINDS as readonly string[]).includes(p.kind) && typeof p.evidence === 'string',
  );
  const squash = (s: string) => s.replace(/\s+/g, '');
  const grounded = shapeOk && pins.every((p: any) => p.evidence.length > 0 && squash(sentence).includes(squash(p.evidence)));
  return { validJson: shapeOk, grounded, kinds: pins.map((p: any) => String(p.kind)) };
}
