export interface RecognitionGap {
  from: number;
  to: number;
}

/** Keeps the display awake only during active recognition and measures interruptions while hidden. */
export function watchInputActivity(onGap: (gap: RecognitionGap) => void) {
  let listening = false;
  let recognizing = false;
  let stopped = false;
  let generation = 0;
  let acquiring: number | undefined;
  let held: WakeLockSentinel | undefined;
  const hiddenGaps: { from: number; to?: number }[] = [];

  const visible = () => document.visibilityState === 'visible';
  const needsLock = () => listening && recognizing && visible();

  async function release(sentinel: WakeLockSentinel): Promise<void> {
    try {
      if (!sentinel.released) await sentinel.release();
    } catch {
      // The browser can also release the lock when this document is hidden.
    }
  }

  function dropLock(): void {
    generation++;
    const previous = held;
    held = undefined;
    if (previous) void release(previous);
  }

  async function acquire(): Promise<void> {
    if (!needsLock() || held || acquiring === generation || !navigator.wakeLock) return;
    const expected = generation;
    acquiring = expected;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (generation !== expected || !needsLock()) {
        await release(sentinel);
      } else if (!sentinel.released) {
        held = sentinel;
        sentinel.addEventListener('release', () => {
          if (held === sentinel) held = undefined;
        }, { once: true });
      }
    } catch {
      // The device or its settings can deny the lock.
    } finally {
      if (acquiring === expected) acquiring = undefined;
    }
  }

  function visibilityChanged(): void {
    if (!visible()) {
      dropLock();
      return;
    }
    const now = Date.now();
    for (const gap of hiddenGaps.splice(0)) {
      onGap({ from: gap.from, to: Math.max(gap.from, gap.to ?? now) });
    }
    void acquire();
  }

  function recognitionEnded(): void {
    if (!listening || !recognizing) return;
    recognizing = false;
    if (!visible()) hiddenGaps.push({ from: Date.now() });
    dropLock();
  }

  function pause(): void {
    listening = false;
    recognizing = false;
    hiddenGaps.length = 0;
    dropLock();
  }

  document.addEventListener('visibilitychange', visibilityChanged);
  return {
    start() {
      if (!stopped) listening = true;
    },
    pause,
    stop() {
      stopped = true;
      pause();
      document.removeEventListener('visibilitychange', visibilityChanged);
    },
    recognitionStarted() {
      if (!listening) return;
      recognizing = true;
      const gap = hiddenGaps.at(-1);
      if (gap && gap.to === undefined) gap.to = Date.now();
      void acquire();
    },
    recognitionEnded,
    recognitionFailed() {
      recognitionEnded();
      listening = false;
    },
  };
}
