import type { TwinFeature } from '../twin';
import type { Language } from './index';

const en = {
  howYouListen: 'How you listen',
  listeningTwin: 'Listening twin',
  calibrationTitle: 'Personalize listening help (optional)',
  setupNotice: 'Subtext learns which lines you ask about, on this device, so it can point them out next time. You can see and delete everything it learns.',
  wordCheckTitle: 'Words you know',
  priorTitle: 'What gets lost?',
  knownAnswer: 'I know this',
  unsureAnswer: 'Not sure',
  learn: 'Learn how I listen',
  pause: 'Pause learning',
  saveFailed: 'This change could not be saved.',
  featureLabels: {
    number: 'Numbers',
    name: 'Names',
    deadline: 'Dates and deadlines',
    condition: 'Conditions and “not”',
    correction: 'Corrections',
    unknown_word: 'New words',
    long_sentence: 'Long sentences',
    question_to_me: 'Questions for you',
  } satisfies Record<TwinFeature, string>,
  reasonWords: {
    number: 'number',
    name: 'name',
    deadline: 'date or deadline',
    condition: 'condition',
    correction: 'correction',
    unknown_word: 'new word',
    long_sentence: 'long sentence',
    question_to_me: 'question for you',
  } satisfies Record<TwinFeature, string>,
};

const ja: typeof en = {
  howYouListen: '聞き方の傾向',
  listeningTwin: '聞き方のツイン',
  calibrationTitle: '聞き取りのヒントを調整（任意）',
  setupNotice: '聞き返した発言の傾向をこの端末で学び、次回は先に知らせます。学んだ内容はすべて確認・削除できます。',
  wordCheckTitle: '知っている言葉',
  priorTitle: '苦手なものは？',
  knownAnswer: '知っている',
  unsureAnswer: 'よくわからない',
  learn: '聞き方の傾向を学ぶ',
  pause: '学習を一時停止',
  saveFailed: '変更を保存できませんでした。',
  featureLabels: {
    number: '数字',
    name: '名前',
    deadline: '日付・期限',
    condition: '条件・否定',
    correction: '訂正',
    unknown_word: '新語',
    long_sentence: '長い文',
    question_to_me: '自分への質問',
  },
  reasonWords: {
    number: '数字',
    name: '名前',
    deadline: '日付・期限',
    condition: '条件',
    correction: '訂正',
    unknown_word: '新語',
    long_sentence: '長い文',
    question_to_me: '自分への質問',
  },
};

export const twinMessages: Record<Language, typeof en> = { en, ja };
