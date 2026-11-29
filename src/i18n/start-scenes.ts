import type { Language } from './index';

/**
 * The scenes after the first on the Start screen: a moment from a semester abroad, the line someone says (English,
 * whatever the app's language), what Subtext catches from it, and a reply the interpreter offers (docs/INTERPRETER.md).
 * Loaded after the first scene is on screen, so the first view stays small.
 */
export interface SceneContent {
  kind: 'phrase' | 'changed' | 'asked';
  place: Record<Language, string>;
  said: string;
  value: Record<Language, string>;
  unit?: string;
  previous?: string;
  reply: string;
}

const same = (text: string): Record<Language, string> => ({ en: text, ja: text });

export const moreScenes: readonly SceneContent[] = [
  {
    kind: 'asked', place: { en: 'In office hours', ja: 'オフィスアワーで' }, said: '“Could you send me the draft by Friday at 3 pm?”',
    value: same('Send the draft by Friday, 3 pm'), reply: 'Just to check: Friday at 3 pm, right?',
  },
  {
    kind: 'phrase', place: { en: 'At the café counter', ja: 'カフェのカウンターで' }, said: '“For here or to go?”',
    value: { en: '“For here” means you eat in.', ja: '「For here」は店内で食べる、の意味。' }, reply: 'For here, please.',
  },
  {
    kind: 'phrase', place: { en: 'At the host family’s table', ja: 'ホストファミリーの食卓で' }, said: '“Do you mind if we eat at 7:30 tonight?”',
    value: { en: '“No” here means go ahead.', ja: 'この「No」は、かまわない、の意味。' }, reply: 'No, I don’t mind. Go ahead.',
  },
  {
    kind: 'changed', place: { en: 'Planning a group project', ja: 'グループ課題の打ち合わせで' }, said: '“Let’s meet at 3 pm. Actually, make it 3:30 pm.”',
    value: same('3:30'), unit: 'p.m.', previous: '3:00 p.m.', reply: 'Just to check: 3:30 pm, not 3 pm, right?',
  },
];
