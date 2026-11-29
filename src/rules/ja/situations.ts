import type { ReplyKind } from '../../ai/prompts';
import type { lines } from '../../i18n/interpreter-lines';

/**
 * Reads Japanese speech for the interpreter: what kind of thing was said and which ready-made replies fit.
 * Speech recognition gives no punctuation, so the ending of the line decides. It returns names of replies in
 * `src/i18n/interpreter-lines.ts`, never text, and says nothing about the person who spoke (AGENTS rules 12 and 17).
 */
export type LineName = keyof typeof lines;
export type JapaneseAct = 'social' | 'question' | 'request' | 'invite' | 'check' | 'statement';
export interface JapaneseReading { act: JapaneseAct; replies: readonly (readonly [ReplyKind, LineName])[] }

export function readJapanese(text: string): JapaneseReading {
  const flat = text.normalize('NFKC').replace(/[\s\u3000、。！？!?,.]/gu, '');
  if (/(?:お元気ですか|元気ですか|調子はどう)$/u.test(flat)) return { act: 'social', replies: [['answer', 'howAreYou']] };
  if (/(?:ありがとう|助かりました|感謝)(?:ございます|ました|します)?$/u.test(flat)) return { act: 'social', replies: [['answer', 'welcome']] };
  if (/(?:すみません|ごめん|ごめんなさい|申し訳ありません|申し訳ございません)$/u.test(flat)) return { act: 'social', replies: [['accept', 'fine']] };
  if (/(?:さようなら|またね|失礼します|お疲れ様でした|お疲れ様です)$/u.test(flat)) return { act: 'social', replies: [['answer', 'bye']] };
  if (/(?:こんにちは|おはよう(?:ございます)?|こんばんは|はじめまして|初めまして)$/u.test(flat)) return { act: 'social', replies: [['answer', 'hello']] };
  if (/(?:わかりましたか|よろしいですか|大丈夫ですか|いいですか)$/u.test(flat)) return { act: 'check', replies: [['accept', 'understand'], ['ask', 'explainAgain']] };
  if (/(?:てください|ていただけますか|てもらえますか|てくれますか|お願いします|お願いできますか|てほしいです)$/u.test(flat)) {
    return { act: 'request', replies: [['accept', 'canDo'], ['decline', 'cannotDo'], ['ask', 'tellMore']] };
  }
  if (/(?:ませんか|ましょうか|いかがですか|どうですか)$/u.test(flat)) {
    return { act: 'invite', replies: [['accept', 'soundsGood'], ['decline', 'notThisTime'], ['ask', 'tellYouLater']] };
  }
  if (/(?:どこ|いつ|何|なに|誰|だれ|どう|どれ|どの|いくら|なぜ|どちら)/u.test(flat) && /か$/u.test(flat)) {
    return { act: 'question', replies: [['decline', 'notSure'], ['ask', 'simpler']] };
  }
  if (/(?:ですか|ますか|でしょうか|ですよね|ますよね|か)$/u.test(flat)) return { act: 'question', replies: [['accept', 'yes'], ['decline', 'no']] };
  return { act: 'statement', replies: [] };
}
