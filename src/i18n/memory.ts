import type { Language } from './index';
import type { MomentKind, PracticeDetail } from '../model/memory';

const en = {
  link: 'What went well', title: 'Conversations that went well', moments: 'Moments',
  empty: 'Moments appear here after you handle something in a conversation or practice.',
  meeting: 'Conversation', practice: 'Practice meeting', practiceLabel: 'Practice', duration: '{n} min',
  note: 'What went well?', addNote: 'Save note', skip: 'Skip', edit: 'Edit memory', titleLabel: 'Your title',
  save: 'Save changes', cancel: 'Cancel', remove: 'Delete memory', confirm: 'Delete this memory and its note from this device?',
  outside: '{outside} of {lines} lines in this conversation fell outside your comfort zone.',
  addressedMany: 'Answered {n} questions asked of you',
  repeated: '{description} ({n} times)',
  practiceDetails: {
    tableTime: 'Caught the corrected table time', cakeShopTime: 'Caught the corrected cake-shop time',
  } satisfies Record<PracticeDetail, string>,
  descriptions: {
    addressed: 'Answered a question asked of you', correctedFigure: 'Caught a corrected figure', correctedDate: 'Caught a corrected date or time',
    correctedDetail: 'Caught a correction', figure: 'Caught a figure', date: 'Caught a date or time', condition: 'Followed a condition',
    word: 'Understood a word or phrase', name: 'Followed who was involved', detail: 'Caught an important detail',
    familiarWord: 'Met a familiar word again without opening its hint',
  } satisfies Record<MomentKind,string>,
  repairs: {
    addressed: 'Asked back about a question and got it', correctedFigure: 'Asked back about a corrected figure and got it',
    correctedDate: 'Asked back about a corrected date or time and got it', correctedDetail: 'Asked back about a correction and got it',
    figure: 'Asked back about a figure and got it', date: 'Asked back about a date or time and got it',
    condition: 'Asked back about a condition and got it', word: 'Asked what a word meant and got it', name: 'Asked who was involved and got it',
    detail: 'Asked back about a detail and got it', familiarWord: 'Asked what a word meant and got it',
  } satisfies Record<MomentKind,string>,
};
const ja: typeof en = {
  link: 'うまくいったこと', title: 'うまくいった会話', moments: 'わかった場面',
  empty: '会話や練習でつかめた内容を、ここで振り返れます。',
  meeting: '会話', practice: '練習会議', practiceLabel: '練習', duration: '{n}分',
  note: 'うまくいったことは？', addNote: 'メモを保存', skip: 'スキップ', edit: '記憶を編集', titleLabel: '自分用のタイトル',
  save: '変更を保存', cancel: 'キャンセル', remove: '記憶を削除', confirm: 'この記憶とメモを端末から削除しますか？',
  outside: 'この会話では、{lines}件の発言のうち{outside}件が、手助けなしで聞ける範囲の外でした。',
  addressedMany: '自分への質問に{n}回答えた',
  repeated: '{description}（{n}回）',
  practiceDetails: {
    tableTime: '訂正後の予約時刻がわかった', cakeShopTime: 'ケーキ店の訂正後の閉店時刻がわかった',
  },
  descriptions: {
    addressed: '自分への質問に答えた', correctedFigure: '訂正後の数字がわかった', correctedDate: '訂正後の日時がわかった',
    correctedDetail: '訂正された内容がわかった', figure: '数字を聞き取れた', date: '日時を聞き取れた', condition: '条件がわかった',
    word: '言葉や表現の意味がわかった', name: '誰のことかわかった', detail: '大切な点を聞き取れた',
    familiarWord: '以前出会った言葉をヒントなしで聞けた',
  },
  repairs: {
    addressed: '質問を聞き返してわかった', correctedFigure: '訂正された数字を聞き返してわかった',
    correctedDate: '訂正された日時を聞き返してわかった', correctedDetail: '訂正を聞き返してわかった',
    figure: '数字を聞き返してわかった', date: '日時を聞き返してわかった', condition: '条件を聞き返してわかった',
    word: '言葉の意味を尋ねてわかった', name: '誰のことか尋ねてわかった', detail: '内容を聞き返してわかった',
    familiarWord: '言葉の意味を尋ねてわかった',
  },
};
export const memoryMessages: Record<Language, typeof en> = {en, ja};
