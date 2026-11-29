import { startLocalSpeech } from '../speech';

const ANSWER_WINDOW_MS = 8_000;

export interface AnswerWindowOptions {
  acceptFinal?(text: string): boolean;
  onFinal(text: string): void;
  onInterim(text: string): void;
  onTimeout(): void;
  onError(): void;
}

export function openAnswerWindow(options: AnswerWindowOptions): () => void {
  const controller = new AbortController();
  const timer = setTimeout(() => finish(options.onTimeout), ANSWER_WINDOW_MS);

  function close(): void {
    clearTimeout(timer);
    controller.abort();
  }

  function finish(callback: () => void): void {
    if (controller.signal.aborted) return;
    close();
    callback();
  }

  void startLocalSpeech('en', {
    signal: controller.signal,
    onInterim: (text) => {
      if (!controller.signal.aborted) options.onInterim(text);
    },
    onFinal: (text) => {
      if (!controller.signal.aborted && (options.acceptFinal?.(text) ?? true)) finish(() => options.onFinal(text));
    },
    onError: () => finish(options.onError),
  });
  return close;
}
