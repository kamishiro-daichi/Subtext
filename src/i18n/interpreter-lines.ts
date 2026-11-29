/**
 * Ready-made replies for the interpreter, each sentence in English and in Japanese. The first is what the user says
 * when the other person speaks English, the second when they speak Japanese; the other one is its meaning.
 * Japanese here is app content (AGENTS rule 16).
 */
export type Pair = readonly [en: string, ja: string];

export const lines = {
  /** What the user says to ask what a word means; `{word}` is the word they picked from the last few seconds. */
  meaningOf: ['What does \u201c{word}\u201d mean?', '\u300c{word}\u300d\u306f\u3069\u3046\u3044\u3046\u610f\u5473\u3067\u3059\u304b\uff1f'],
  yes: ['Yes.', 'はい。'],
  no: ['No.', 'いいえ。'],
  abilityYes: ['Yes, I can.', 'はい、できます。'],
  abilityNo: ['No, I can\u2019t.', 'いいえ、できません。'],
  hello: ['Hello! How are you?', 'こんにちは。お元気ですか？'],
  howAreYou: ['I’m good, thank you. And you?', '元気です、ありがとう。あなたは？'],
  niceToMeet: ['Nice to meet you too.', 'こちらこそ、はじめまして。'],
  myNameIs: ['Nice to meet you.', 'はじめまして。よろしくお願いします。'],
  thanks: ['Thank you!', 'ありがとうございます！'],
  welcome: ['You’re welcome.', 'どういたしまして。'],
  fine: ['That’s okay. No problem.', '大丈夫ですよ。気にしないでください。'],
  bye: ['Thank you. You too!', 'ありがとう。あなたも！'],
  attention: ['Yes? How can I help?', 'はい、どうしましたか？'],
  from: ['I’m from …', '…から来ました。'],
  name: ['My name is …', '私の名前は…です。'],
  studying: ['I’m studying …', '…を勉強しています。'],
  working: ['I work as …', '…の仕事をしています。'],
  think: ['I think …', '私は…と思います。'],
  notSureYet: ['Sorry, I’m not sure yet.', 'すみません、まだわかりません。'],
  because: ['Because …', 'なぜなら…'],
  whatMean: ['Sorry, what do you mean?', 'すみません、どういう意味ですか？'],
  whatTime: ['What time is good for you?', '何時ならご都合がいいですか？'],
  tellLater: ['Sorry, I’m not sure yet. Can I tell you later?', 'すみません、まだわかりません。あとで連絡してもいいですか？'],
  like: ['I’d like …', '…がいいです。'],
  choices: ['What are the choices?', 'どんな選択肢がありますか？'],
  itIsAbout: ['It\u2019s about \u2026', '今は\u2026ごろです。'],
  about: ['About …', '約…です。'],
  notSure: ['Sorry, I’m not sure.', 'すみません、よくわかりません。'],
  simpler: ['Could you ask that in a simpler way?', 'もう少し簡単な言い方で聞いてもらえますか？'],
  order: ['I’d like …, please.', '…をお願いします。'],
  moreTime: ['Could I have a little more time?', 'もう少し時間をください。'],
  thatsAll: ['That’s all, thank you.', '以上です、ありがとう。'],
  oneMore: ['Yes, one more thing.', 'はい、もう一つお願いします。'],
  forHere: ['For here, please.', 'ここで食べます。'],
  toGo: ['To go, please.', '持ち帰りです。'],
  card: ['Card, please.', 'カードでお願いします。'],
  cash: ['Cash, please.', '現金でお願いします。'],
  haveQuestion: ['Yes, I have a question.', 'はい、質問があります。'],
  noQuestion: ['No questions. Thank you.', '質問はありません。ありがとう。'],
  understand: ['Yes, I understand.', 'はい、わかりました。'],
  explainAgain: ['Sorry, I didn’t understand. Could you explain again?', 'すみません、よくわかりませんでした。もう一度説明してもらえますか？'],
  canDo: ['Sure, I can do that.', 'はい、できます。'],
  cannotDo: ['Sorry, I’m not able to do that.', 'すみません、それはできません。'],
  tellMore: ['Could you tell me more about it?', 'もう少し詳しく教えてもらえますか？'],
  iSee: ['I see. Thanks for telling me.', 'なるほど。教えてくれてありがとうございます。'],
  giveMoment: ['Could you give me a moment to think?', '少し考える時間をもらえますか？'],
  changeTopic: ['By the way, can I ask you about something else?', 'ところで、別のことを聞いてもいいですか？'],
  wrapUp: ['I need to go now. It was nice talking to you.', 'そろそろ失礼します。お話しできてよかったです。'],
  dontMind: ['No, I don’t mind. Go ahead.', 'いいですよ、どうぞ。（「No」は「かまわない」の意味）'],
  ratherNot: ['Sorry, I’d rather you didn’t.', 'すみません、できればやめてください。'],
  fineIf: ['Yes, that’s fine.', 'はい、いいですよ。'],
  ratherNotMe: ['Sorry, I’d rather not.', 'すみません、できれば避けたいです。'],
  hereYouGo: ['Sure, here you go.', 'はい、どうぞ。'],
  notWithMe: ['Sorry, I don’t have it with me.', 'すみません、今は持っていません。'],
  yesPlease: ['Yes, please. Thank you.', 'はい、お願いします。ありがとう。'],
  noThanks: ['No, thank you.', 'いえ、大丈夫です。ありがとう。'],
  soundsGood: ['Sure, that sounds good.', 'いいですね、ぜひ。'],
  notThisTime: ['Thank you, but I can’t this time.', 'ありがとう、でも今回は難しいです。'],
  tellYouLater: ['Can I tell you later?', 'あとで返事してもいいですか？'],
  worksForMe: ['That works for me.', 'それで大丈夫です。'],
  doesNotWork: ['Sorry, that doesn’t work for me.', 'すみません、その案は難しいです。'],
  another: ['Is there another option?', 'ほかの案はありますか？'],
  willDo: ['Okay, I’ll do that.', 'わかりました、そうします。'],
  showMe: ['Could you show me how?', 'やり方を教えてもらえますか？'],
  cannotDoIt: ['Sorry, I can’t do that.', 'すみません、それはできません。'],
  thankHelp: ['Thank you, that helps.', 'ありがとう、助かります。'],
  askIfNeed: ['Thank you. I’ll ask if I need help.', 'ありがとう。必要なら聞きます。'],
} satisfies Record<string, Pair>;

/** The sentence that asks the speaker to confirm a time, date or amount exactly as it was said (`was`: what they corrected). */
export function readbackPair(from: 'en' | 'ja', spoken: string, written: string, was?: string): Pair {
  if (from === 'ja') {
    return [`Just to check: \u201c${spoken}\u201d${was ? `, not \u201c${was}\u201d` : ''}, right?`,
      `確認です。\u300c${written}\u300d${was ? `（\u300c${was}\u300dではなく）` : ''}ですね？`];
  }
  return [`Just to check: ${spoken}${was ? `, not ${was}` : ''}, right?`,
    `確認です。\u300c${written}\u300d${was ? `（\u300c${was}\u300dではなく）` : ''}で合っていますか？`];
}

/** What joins a day to its time when a translation says them together ("Friday at 3 pm"). */
export const dayAtTime = { ja: 'の', es: ' a las ' } as const;

/** Words with which a speaker corrects themselves in Japanese ("3時、やっぱり4時"). */
export const japaneseCorrection = /やっぱり|じゃなくて|ではなく|いや|間違え|訂正/u;

/**
 * Plain English mode: no translation, so each reply says what it does instead. A few lines need more than the
 * kind of reply says; the rest fall back to `plainKinds`.
 */
export const plainKinds = {
  answer: 'Answers the question.',
  accept: 'Says yes.',
  decline: 'Politely says no.',
  ask: 'Asks them to explain or repeat.',
} as const;

export const plainMeaning = new Map<Pair, string>([
  [lines.dontMind, 'In English, “No” here means you are fine with it.'],
  [lines.explainAgain, 'Says you did not follow and asks them to explain again.'],
  [lines.understand, 'Says you followed it.'],
  [lines.iSee, 'Shows you heard them. Nothing more is needed.'],
  [lines.tellMore, 'Keeps them talking about it.'],
  [lines.giveMoment, 'Asks them to wait while you think.'],
  [lines.changeTopic, 'Moves to another subject.'],
  [lines.wrapUp, 'Ends the conversation politely.'],
  [lines.tellYouLater, 'Asks for time before you answer.'],
  [lines.tellLater, 'Asks for time before you answer.'],
  [lines.notThisTime, 'Politely says no to this one.'],
  [lines.moreTime, 'Asks for a little more time.'],
  [lines.whatMean, 'Asks what they meant.'],
  [lines.simpler, 'Asks for a simpler question.'],
]);

/** What the other person is doing with a line, in plain words. A statement has none unless it holds a figure. */
export const plainActs = {
  question: 'They’re asking you a question.',
  request: 'They’re asking you to do something.',
  invite: 'They’re inviting you.',
  offer: 'They’re offering you something.',
  check: 'They’re checking that you understood.',
  instruction: 'They’re telling you what to do.',
  social: 'A friendly phrase. A short reply is enough.',
  statement: 'They’re telling you something.',
} as const;

export const plainReadback = 'Checks that you heard it right.';
export const plainOffer = 'Checks what they mean.';
export const plainBlank = 'Fill in the blank.';
