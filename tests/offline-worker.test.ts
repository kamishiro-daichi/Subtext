import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

const origin = 'https://subtext.example';
const fonts = ['/fonts/BIZUDPGothic-Regular.woff2', '/fonts/BIZUDPGothic-Bold.woff2'];
const shell = ['/index.html', '/fonts/AtkinsonHyperlegible-Regular.woff2'];
const room = ['/assets/room-scene-A1.js', '/assets/three-B2.js', '/assets/room-C3.css'];
const precacheMessage = 'subtext-precache-japanese-fonts';

interface EventData {
  data?: unknown;
  origin?: string;
  ports?: { postMessage(value: boolean): void }[];
  request?: Request;
  waitUntil(value: Promise<unknown>): void;
  respondWith(value: Promise<unknown>): void;
}

function workerHarness() {
  const template = readFileSync(new URL('../src/service-worker.js', import.meta.url), 'utf8');
  const handlers = new Map<string, (event: EventData) => void>();
  const staticFiles = new Set<string>();
  const addAll = vi.fn(async (paths: (Request | string)[]) => {
    for (const path of paths) staticFiles.add(typeof path === 'string' ? path : new URL(path.url).pathname);
  });
  const cache = {
    addAll,
    put: vi.fn(async (request: Request, _response: Response) => {
      staticFiles.add(new URL(request.url).pathname);
    }),
    match: async (path: string | Request) => {
      const file = typeof path === 'string' ? path : new URL(path.url).pathname;
      return staticFiles.has(file) ? new Response('cached') : undefined;
    },
  };
  const fetch = vi.fn(async (_request: Request, _options?: RequestInit) => new Response('network'));
  const claim = vi.fn(async () => {});
  const localRequest = function (url: string, options?: RequestInit) {
    return new Request(new URL(url, origin), options);
  };
  runInNewContext(template.replace('__APP_CACHE__', '"test-cache"')
    .replace('__APP_PATHS__', JSON.stringify(shell))
    .replace('__APP_JAPANESE_FONTS__', JSON.stringify(fonts))
    .replace('__APP_DEFERRED_PATHS__', JSON.stringify(room)), {
    self: {
      location: { origin },
      clients: { claim },
      addEventListener: (event: string, handler: (event: EventData) => void) => handlers.set(event, handler),
    },
    caches: { open: async () => cache, keys: async () => [] },
    Request: localRequest, URL, Response, fetch,
  });

  function trigger(type: string, data: Omit<EventData, 'waitUntil' | 'respondWith'> = {}) {
    let done: Promise<unknown> = Promise.resolve();
    const complete = (value: Promise<unknown>) => { done = value; };
    handlers.get(type)?.({ ...data, waitUntil: complete, respondWith: complete });
    return done;
  }
  return { trigger, staticFiles, addAll, fetch, put: cache.put, claim };
}

it('pre-caches the common shell, and waits for a same-origin message to cache Japanese fonts', async () => {
  const { trigger, staticFiles, addAll, fetch } = workerHarness();
  await trigger('install');
  expect([...staticFiles]).toEqual(shell);
  const request = new Request(new URL(fonts[0], origin));
  await trigger('fetch', { request });
  expect(fetch).toHaveBeenCalledExactlyOnceWith(request);
  expect([...staticFiles]).toEqual(shell);

  const port = { postMessage: vi.fn() };
  await trigger('message', { data: { type: precacheMessage, urls: ['/private.txt'] }, origin, ports: [port] });
  await trigger('message', { data: precacheMessage, origin: 'https://elsewhere.example', ports: [port] });
  expect(addAll).toHaveBeenCalledTimes(1);
  expect(port.postMessage).not.toHaveBeenCalled();

  const requestWarmup = () => trigger('message', { data: precacheMessage, origin, ports: [port] });
  await Promise.all([requestWarmup(), requestWarmup()]);
  await requestWarmup();
  expect([...staticFiles]).toEqual([...shell, ...fonts]);
  expect(addAll).toHaveBeenCalledTimes(2);
  expect(addAll.mock.calls[1][0]).toEqual(fonts.map((url) => expect.objectContaining({
    url: new URL(url, origin).href, mode: 'same-origin', redirect: 'error',
  })));
  expect(port.postMessage.mock.calls).toEqual([[true], [true], [true]]);
  await trigger('fetch', { request });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('installs without the scene and caches each requested room dependency for offline use', async () => {
  const { trigger, claim, staticFiles, fetch, put } = workerHarness();
  await trigger('install');
  await trigger('activate');
  expect(claim).toHaveBeenCalledOnce();
  expect([...staticFiles]).toEqual(shell);
  expect(fetch).not.toHaveBeenCalled();

  const requests = room.map((path) => new Request(new URL(path, origin)));
  for (const request of requests) {
    const response = await trigger('fetch', { request }) as Response;
    expect(await response.text()).toBe('network');
    expect(fetch).toHaveBeenLastCalledWith(request, { mode: 'same-origin', redirect: 'error' });
  }
  expect([...staticFiles]).toEqual([...shell, ...room]);
  expect(put).toHaveBeenCalledTimes(room.length);

  fetch.mockRejectedValue(new Error('offline'));
  for (const request of requests) {
    const response = await trigger('fetch', { request }) as Response;
    expect(await response.text()).toBe('cached');
  }
  expect(fetch).toHaveBeenCalledTimes(room.length);
});

it('bypasses other URLs and never stores failed, redirected, or partial responses', async () => {
  const { trigger, fetch, put } = workerHarness();
  const url = new URL(room[0], origin);
  const requests = [
    new Request(new URL(room[0], 'https://elsewhere.example')),
    new Request(new URL('/assets/room-scene-obsolete.js', origin)),
    new Request(new URL('/api/meeting', origin)),
    new Request(url.href + '?modified=1'),
    new Request(url.href + '#modified'),
    new Request(url, { method: 'POST' }),
    new Request(url, { headers: { range: 'bytes=0-499' } }),
  ];
  for (const request of requests) {
    expect(await trigger('fetch', { request })).toBeUndefined();
  }
  expect(fetch).not.toHaveBeenCalled();

  const redirected = new Response('redirected');
  Object.defineProperty(redirected, 'redirected', { value: true });
  for (const response of [new Response('gone', { status: 404 }), new Response('partial', { status: 206 }), redirected]) {
    fetch.mockResolvedValueOnce(response);
    expect(await trigger('fetch', { request: new Request(url) })).toBe(response);
  }
  expect(put).not.toHaveBeenCalled();
});
