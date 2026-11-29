import type { Language } from './index';

/**
 * Fictional messages for "Try an example" on Read a message, in the language of the text. Each holds a
 * request with a day, an amount, a condition, a correction and a phrase from the dictionary, so a first
 * visitor sees every kind of point without pasting anything of their own.
 */
export const pasteSamples: Record<Language, string> = {
  en: 'Hi Sam, could you send me the updated vendor estimate by Thursday? The budget is 12,000 dollars, and we will only sign if Legal approves. Sorry, I mean Wednesday, not Thursday. Let\'s circle back on the timeline next week.',
  ja: '佐藤さん、お疲れさまです。更新した見積もりを木曜までに送ってもらえますか。予算は12万円で、法務の承認が取れた場合のみ契約します。すみません、木曜ではなく水曜でした。スケジュールは来週あらためて相談させてください。',
};
