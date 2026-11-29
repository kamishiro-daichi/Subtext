import type { Language } from './index';

const en = {
  agreementTitle: 'Allow cloud AI for this practice?',
  agreementData: 'Subtext sends fixed fictional practice lines and generic instructions to Google. Your name, answers and listener model stay on this device.',
  agreementGoogle: 'Google may use the text to improve its products on the free Gemini tier, and people may read it.',
  agree: 'Allow cloud AI for this practice',
  decline: 'Keep practice on this device',
  agreed: 'Cloud AI is allowed for this practice.',
  revoke: 'Turn off cloud AI for this practice',
  deviceReady: 'On-device AI is available for recaps.',
  rewritten: 'Rewritten for you',
  fictionalRecap: 'Fictional lines in plain words',
  deviceSource: 'On-device AI',
  cloudSource: 'Cloud AI',
  whatWasSent: 'What was sent',
  fictionalInput: 'Fictional input',
  systemInstructions: 'System instructions',
  glosses: 'Term explanations',
} as const;

const ja: Record<keyof typeof en, string> = {
  agreementTitle: 'この練習でクラウドAIを使いますか？',
  agreementData: '台本にある架空の発言と共通の指示文をGoogleに送信します。あなたの名前、回答、聞き方のモデルはこの端末に残ります。',
  agreementGoogle: 'Geminiの無料枠では、送信した文章がGoogleの製品改善に使われ、人が読む場合があります。',
  agree: 'この練習でクラウドAIを使う',
  decline: 'この端末だけで練習する',
  agreed: 'この練習ではクラウドAIの利用が許可されています。',
  revoke: 'この練習でクラウドAIをオフにする',
  deviceReady: '聞き返しに端末内AIを使えます。',
  rewritten: 'あなた向けに書き換え',
  fictionalRecap: '架空の発言を平易な言葉で表示',
  deviceSource: '端末内AI',
  cloudSource: 'クラウドAI',
  whatWasSent: '送信した内容',
  fictionalInput: '架空の発言',
  systemInstructions: '共通の指示文',
  glosses: '用語の説明',
};

export const practiceRecapMessages: Record<Language, Record<keyof typeof en, string>> = { en, ja };
