export const readbackCopy = {
  en: {
    task: 'Just to confirm: {what}, by {when}?',
    when: 'Just to confirm: {when}?',
    condition: 'Just to confirm: only if {condition}?',
    changed: 'Just to confirm: {current}, not {previous}?',
    number: 'Just to confirm: {number}?',
  },
  ja: {
    task: '確認です。{what}は{when}まで、で合っていますか？',
    when: '確認です。{when}、で合っていますか？',
    condition: '確認です。「{condition}」が条件、で合っていますか？',
    changed: '確認です。{previous}ではなく{current}、で合っていますか？',
    number: '確認です。{number}、で合っていますか？',
  },
} as const;
