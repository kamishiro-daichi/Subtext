import { englishClockTimes } from '../rules/en/clock';

// Apply at the display boundary so rule offsets and original words stay intact.
export function keepUnitsTogether(text: string): string {
  let displayed = text;
  for (const { index, evidence } of englishClockTimes(text)) {
    // Replacing each space with one character keeps subsequent source offsets valid.
    displayed = displayed.slice(0, index) + evidence.replace(/[ \t]/gu, '\u00a0') + displayed.slice(index + evidence.length);
  }
  return displayed
    .replace(/\b(\d+)[ \t]+of[ \t]+(\d+)\b/giu, '$1\u00a0of\u00a0$2')
    .replace(/(\d)[ \t]+(?=(?:[ap]\.?m\.?\b|%|(?:dollars?|euros?|pounds?|yen|cents?|percent|USD|EUR|GBP|JPY)\b))/giu, '$1\u00a0')
    .replace(/([$¥€£])[ \t]+(?=\d)/gu, '$1\u00a0');
}
