export const liveGlance = {
  en: {
    someone: 'Someone', you: 'You', changed: 'Changed', time: 'Time', date: 'Date', money: 'Money',
    phrase: 'Usually means', everything: 'Everything said', back: 'Back to cards', stillLost: 'Still lost',
    understood: 'Got it', waiting: 'Waiting for speech…', lastLines: 'Latest speech',
    secondsAgo: '{seconds} seconds ago', secondAgo: '1 second ago', justNow: 'just now',
    noSpeech: 'No recent words to explain.', lost: 'Marked to check.', asked: 'For you',
    meaning: 'What was that?', changedWhy: 'An earlier value was corrected.',
    currency: /[$€£¥]|\b(?:dollars?|euros?|pounds?|yen|bucks?|quid|cents?)\b/iu,
  },
  ja: {
    someone: '誰か', you: '自分', changed: '変更', time: '時刻', date: '日付', money: '金額',
    phrase: 'よくある意味', everything: '会話の一覧', back: 'カードに戻る', stillLost: 'まだ分からない',
    understood: '分かった', waiting: '発話待ち…', lastLines: '直近の発言',
    secondsAgo: '{seconds}秒前', secondAgo: '1秒前', justNow: 'たった今',
    noSpeech: '直近の発言はありません。', lost: '確認したい箇所に記録しました。', asked: 'あなたへ',
    meaning: '今なんて？', changedWhy: '前に出た内容が訂正されました。',
    currency: /[$€£¥円]|ドル|ユーロ|ポンド|セント/u,
  },
} as const;
