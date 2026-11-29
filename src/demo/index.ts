import type { Language } from '../rules';

interface DemoLine {
  at: number;
  text: string;
}

export const DEMO_DURATION_MS = 90_000;
export const DEMO_LISTENER = { en: 'Alex', ja: '鈴木' } as const;

// These fictional sentences are also the exact allowlist for the demo's cloud route.
const script: Readonly<Record<Language, readonly DemoLine[]>> = {
  en: [
    { at: 0, text: 'Ms. Vale, could you send the vendor estimate by next Friday?' },
    { at: 4_000, text: 'Alex, what do you think about the API quota?' },
    { at: 8_000, text: 'Actually, make that next Thursday.' },
    { at: 13_000, text: 'We will sign the contract only if Legal approves.' },
    { at: 19_000, text: 'The review budget is 12,000 dollars.' },
    { at: 25_000, text: 'Could you add a burn-down chart to the sprint planning notes?' },
    { at: 32_000, text: 'We do not publish the baseline before sign-off.' },
    { at: 39_000, text: 'The review is due by the end of the month.' },
    { at: 46_000, text: 'Mr. Brooks, please book the review room.' },
    { at: 52_000, text: 'Latency fell by 20 percent in the trial.' },
    { at: 58_000, text: 'Actually, make that 25 percent.' },
    { at: 65_000, text: 'Alex, can you check the backlog by tomorrow?' },
    { at: 71_000, text: 'If the review room is full, use the small study room.' },
    { at: 78_000, text: 'I need you to share the notes by EOD.' },
    { at: 85_000, text: 'Thanks for making time for the review.' },
  ],
  ja: [
    { at: 0, text: '田中さん、来週金曜までに見積もりを送ってください。' },
    { at: 4_000, text: '鈴木さん、APIの上限についてどう思いますか。' },
    { at: 8_000, text: 'あ、やっぱり来週木曜で。' },
    { at: 13_000, text: '法務が承認した場合だけ契約します。' },
    { at: 19_000, text: 'レビューの予算は十二万円です。' },
    { at: 25_000, text: 'スプリント計画にバーンダウンチャートを追加してください。' },
    { at: 32_000, text: 'サインオフまではベースラインを公開しないでください。' },
    { at: 39_000, text: 'レビューの締め切りは月末です。' },
    { at: 46_000, text: '佐藤さん、レビューの部屋を予約してください。' },
    { at: 52_000, text: '試験ではレイテンシが二割減りました。' },
    { at: 58_000, text: '訂正します、二十五パーセントです。' },
    { at: 65_000, text: '鈴木さん、明日までにバックログを確認してもらえますか。' },
    { at: 71_000, text: 'レビューの部屋が満室の場合は、小会議室を使ってください。' },
    { at: 78_000, text: '今日中にメモを共有してください。' },
    { at: 85_000, text: 'レビューのお時間をいただきありがとうございました。' },
  ],
};

export const DEMO_LINES: Readonly<Record<Language, readonly string[]>> = Object.freeze({
  en: Object.freeze(script.en.map((line) => line.text)),
  ja: Object.freeze(script.ja.map((line) => line.text)),
});

export interface DemoPlayback {
  stop(): void;
  pause(): void;
  resume(): void;
}

export function playDemo(
  lang: Language,
  onLine: (text: string, index: number) => void,
  onEnd?: () => void,
): DemoPlayback {
  const lines = script[lang];
  let index = 0;
  let elapsed = 0;
  let started = Date.now();
  let paused = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stop(): void {
    stopped = true;
    clearTimeout(timer);
  }

  function tick(): void {
    if (paused || stopped) return;
    const line = lines[index];
    const played = elapsed + Date.now() - started;
    if (line && played >= line.at) {
      index++;
      onLine(line.text, index - 1);
      tick();
    } else if (!line && played >= DEMO_DURATION_MS) {
      stop();
      onEnd?.();
    } else {
      timer = setTimeout(tick, (line?.at ?? DEMO_DURATION_MS) - played);
    }
  }

  function pause(): void {
    if (paused || stopped) return;
    elapsed += Date.now() - started;
    paused = true;
    clearTimeout(timer);
  }

  function resume(): void {
    if (!paused || stopped) return;
    started = Date.now();
    paused = false;
    tick();
  }

  tick();
  return { stop, pause, resume };
}
