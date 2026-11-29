import type { Language } from './index';

const en = {
  title: 'Conversation memo', oneMinute: '1 minute', minutes: '{n} minutes', brief: 'Under a minute',
  time: 'Time', date: 'Date', change: 'Change', money: 'Money', number: 'Number', first: 'First said',
  you: 'You', request: 'Request', question: 'Question', condition: 'Condition', phrase: 'Phrase',
  gloss: 'Usually means {meaning}', empty: 'No agreements to show.',
  noAsks: 'No repeats requested.', once: 'Asked once.', twice: 'Asked twice.', asks: 'Asked {n} times.',
  keep: 'Keep', remove: 'Delete', saveFailed: 'Could not save on this device. Try Keep again.',
  fast: 'Went by fast', confirm: 'To confirm, you could say',
  ranTitle: 'How it ran',
  aiNone: 'AI was not needed. The rules covered this conversation.',
  aiOff: 'AI was off on this device. The rules covered this conversation.',
  aiDeviceOne: 'AI rewrote the 1 line where you needed the most help, on this device.',
  aiDevice: 'AI rewrote the {n} lines where you needed the most help, all on this device.',
  aiMixed: 'AI rewrote the {n} lines where you needed the most help: {d} on this device, {c} in the cloud.',
  stayed: 'Nothing from this conversation left this device.',
  fictionCloud: 'Only the fictional demo lines went to the cloud.',
};
const ja: typeof en = {
  title: '会話のメモ', oneMinute: '1分', minutes: '{n}分', brief: '1分未満',
  time: '時刻', date: '日付', change: '訂正', money: '金額', number: '数量', first: '最初の発言',
  you: 'あなた', request: '依頼', question: '質問', condition: '条件', phrase: '表現',
  gloss: 'よくある意味は「{meaning}」', empty: '記録する取り決めはありません。',
  noAsks: '聞き返しはありませんでした。', once: '1回聞き返しました。', twice: '2回聞き返しました。', asks: '{n}回聞き返しました。',
  keep: '保存', remove: '削除', saveFailed: '端末に保存できませんでした。もう一度「保存」を押してください。',
  fast: '速く流れた発言', confirm: '確認するなら',
  ranTitle: '今回の動き方',
  aiNone: 'AIは使いませんでした。この会話はルールだけで足りました。',
  aiOff: 'この端末ではAIがオフでした。この会話はルールだけで動きました。',
  aiDeviceOne: 'いちばん手助けが要った1行だけ、AIがこの端末の中で言い換えました。',
  aiDevice: 'いちばん手助けが要った{n}行だけ、AIが言い換えました。すべてこの端末の中です。',
  aiMixed: 'いちばん手助けが要った{n}行をAIが言い換えました（この端末で{d}行、クラウドで{c}行）。',
  stayed: 'この会話の言葉は、端末の外に出ていません。',
  fictionCloud: 'クラウドに送ったのは、架空のデモの台詞だけです。',
};
export const memoMessages: Record<Language, typeof en> = { en, ja };
