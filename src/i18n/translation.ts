export const translationMessages = {
  en: {
    setting: 'My language', names: { en: 'English', ja: 'Japanese', es: 'Spanish' },
    inLanguage: 'In {language}', unavailable: 'Translation is unavailable on this device.',
    pending: 'Translating…', nano: 'On-device AI', translator: 'Chrome Translator',
  },
  ja: {
    setting: '自分の言語', names: { en: '英語', ja: '日本語', es: 'スペイン語' },
    inLanguage: '{language}で', unavailable: 'この端末では翻訳を利用できません。',
    pending: '翻訳中…', nano: '端末内 AI', translator: 'Chrome 翻訳',
  },
} as const;
