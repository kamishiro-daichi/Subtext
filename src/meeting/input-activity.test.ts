// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchInputActivity } from './input-activity';

class Sentinel extends EventTarget {
  released = false;
  release = vi.fn(async () => {
    this.released = true;
    this.dispatchEvent(new Event('release'));
  });
}

let time: number;
let state: DocumentVisibilityState;
let controller: ReturnType<typeof watchInputActivity>;

function visibility(stateAfterChange: DocumentVisibilityState, at: number): void {
  time = at;
  state = stateAfterChange;
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  time = 0;
  state = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state);
  vi.spyOn(Date, 'now').mockImplementation(() => time);
});

afterEach(() => {
  controller?.stop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('holds the screen lock while recognizing, reacquires it on return and releases it on pause', async () => {
  const first = new Sentinel();
  const second = new Sentinel();
  const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  vi.stubGlobal('navigator', { wakeLock: { request } });
  const onGap = vi.fn();
  controller = watchInputActivity(onGap);
  controller.start();
  expect(request).not.toHaveBeenCalled();
  controller.recognitionStarted();
  await Promise.resolve();
  expect(request).toHaveBeenCalledExactlyOnceWith('screen');
  visibility('hidden', 50);
  expect(first.release).toHaveBeenCalledOnce();
  visibility('visible', 200);
  await Promise.resolve();
  expect(request).toHaveBeenCalledTimes(2);
  controller.pause();
  expect(second.release).toHaveBeenCalledOnce();
  expect(onGap).not.toHaveBeenCalled();
});

it('releases a request that resolves after the session has stopped', async () => {
  const sentinel = new Sentinel();
  let resolve!: (sentinel: Sentinel) => void;
  const request = vi.fn(() => new Promise<Sentinel>((complete) => { resolve = complete; }));
  vi.stubGlobal('navigator', { wakeLock: { request } });
  controller = watchInputActivity(vi.fn());
  controller.start();
  controller.recognitionStarted();
  controller.stop();
  resolve(sentinel);
  await Promise.resolve();
  expect(sentinel.release).toHaveBeenCalledOnce();
  visibility('visible', 100);
  expect(request).toHaveBeenCalledTimes(1);
});

it('releases the old pending request without affecting the lock reacquired after pause', async () => {
  const stale = new Sentinel();
  const current = new Sentinel();
  let resolve!: (sentinel: Sentinel) => void;
  const request = vi.fn().mockImplementationOnce(() => new Promise<Sentinel>((complete) => { resolve = complete; }))
    .mockResolvedValueOnce(current);
  vi.stubGlobal('navigator', { wakeLock: { request } });
  controller = watchInputActivity(vi.fn());
  controller.start();
  controller.recognitionStarted();
  controller.pause();
  controller.start();
  controller.recognitionStarted();
  await Promise.resolve();
  resolve(stale);
  await Promise.resolve();
  expect(stale.release).toHaveBeenCalledOnce();
  expect(current.release).not.toHaveBeenCalled();
  controller.stop();
  expect(current.release).toHaveBeenCalledOnce();
});

it('reports the exact hidden interruption and restart times even without Wake Lock support', () => {
  vi.stubGlobal('navigator', {});
  const onGap = vi.fn();
  controller = watchInputActivity(onGap);
  controller.start();
  controller.recognitionStarted();
  visibility('hidden', 50);
  time = 75;
  controller.recognitionEnded();
  time = 150;
  controller.recognitionStarted();
  expect(onGap).not.toHaveBeenCalled();
  visibility('visible', 225);
  expect(onGap).toHaveBeenCalledExactlyOnceWith({ from: 75, to: 150 });
});

it('reports a terminal hidden failure up to the return without trying to wake the display again', async () => {
  const request = vi.fn().mockResolvedValue(new Sentinel());
  vi.stubGlobal('navigator', { wakeLock: { request } });
  const onGap = vi.fn();
  controller = watchInputActivity(onGap);
  controller.start();
  controller.recognitionStarted();
  await Promise.resolve();
  visibility('hidden', 50);
  time = 75;
  controller.recognitionEnded();
  controller.recognitionFailed();
  visibility('visible', 225);
  expect(onGap).toHaveBeenCalledExactlyOnceWith({ from: 75, to: 225 });
  expect(request).toHaveBeenCalledTimes(1);
});

it('does not report a gap for intentional pause or for foreground recognition restarts', () => {
  vi.stubGlobal('navigator', {});
  const onGap = vi.fn();
  controller = watchInputActivity(onGap);
  controller.start();
  controller.recognitionStarted();
  controller.recognitionEnded();
  controller.recognitionStarted();
  visibility('hidden', 50);
  controller.pause();
  controller.recognitionEnded();
  visibility('visible', 225);
  expect(onGap).not.toHaveBeenCalled();
});
