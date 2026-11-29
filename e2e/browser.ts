import { mkdir } from 'node:fs/promises';
import { test as base, expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { stubBrowserAudio } from './browser-audio';

const browserRequests = new WeakMap<Page, string[]>();

export const test = base.extend<{ observeBrowser: void }>({
  observeBrowser: [async ({ page, context, baseURL }, use) => {
    const failures: string[] = [];
    const external: string[] = [];
    const requests: string[] = [];
    browserRequests.set(page, requests);
    context.on('request', (request) => {
      const url = new URL(request.url());
      if (url.origin === baseURL) requests.push(url.pathname);
    });
    page.on('pageerror', (error) => failures.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') failures.push(message.text());
    });
    await context.route('**/*', async (route) => {
      const origin = new URL(route.request().url()).origin;
      if (origin === baseURL) await route.continue();
      else {
        external.push(origin);
        await route.abort();
      }
    });
    await page.addInitScript(stubBrowserAudio);
    await page.clock.install({ time: new Date('2026-11-22T17:00:00Z') });
    await use();
    expect(await audio(page).then(({ violations }) => violations)).toEqual([]);
    expect(failures).toEqual([]);
    expect(external).toEqual([]);
  }, { auto: true }],
});

export { expect } from '@playwright/test';

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
export const action = (page: Page, name: string) => button(page, name).or(page.getByRole('link', { name, exact: true }));
export const audio = (page: Page) => page.evaluate(() => window.subtextTestAudio.state());

export async function start(page: Page) {
  await page.goto('/');
  await expect(button(page, 'Try a recorded one')).toBeVisible();
  await page.clock.pauseAt(new Date('2026-11-22T17:01:00Z'));
}

export async function advance(page: Page, target: Locator, limitMs = 115_000): Promise<void> {
  const tick = 2_000;
  for (let elapsed = 0; elapsed < limitMs; elapsed += tick) {
    if (await target.isVisible()) return;
    await page.clock.runFor(tick);
  }
  await expect(target).toBeVisible({ timeout: 750 });
}

export async function hear(page: Page, text: string, confidence?: number): Promise<void> {
  await expect.poll(() => audio(page).then(({ microphoneOpen }) => microphoneOpen)).toBe(true);
  await page.evaluate((args) => window.subtextTestAudio.hear(args.text, args.confidence), { text, confidence });
}

export async function replyOutLoud(page: Page, text: string, within: Locator = page.locator('main')): Promise<void> {
  const microphone = within.getByRole('button', { name: 'Answer out loud', exact: true });
  await microphone.click();
  await hear(page, text);
  await expect.poll(() => audio(page).then(({ microphoneOpen }) => microphoneOpen)).toBe(false);
}

export async function assets(page: Page): Promise<string[]> {
  const entries = await page.evaluate(() => performance.getEntriesByType('resource').map(({ name }) => new URL(name).pathname));
  return [...new Set([...(browserRequests.get(page) ?? []), ...entries])];
}

export const roomAsset = /\/(?:room-scene|three(?:[.-]|$))/i;
export const comfortAsset = /\/(?:comfort-scene|comfort-zone-scene|growth-scene|three(?:[.-]|$))/i;

export async function expectVisualScenesDeferred(page: Page): Promise<void> {
  const loaded = (await assets(page)).filter((file) => roomAsset.test(file) || comfortAsset.test(file));
  const cached = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const stores = await Promise.all((await caches.keys()).map((name) => caches.open(name)));
    const requests = (await Promise.all(stores.map((cache) => cache.keys()))).flat();
    return requests.map(({ url }) => new URL(url).pathname);
  });
  expect(loaded).toEqual([]);
  expect(cached.filter((file) => roomAsset.test(file) || comfortAsset.test(file))).toEqual([]);
}

export async function screenshot(page: Page, info: TestInfo, name: string): Promise<void> {
  if (process.env.E2E_CAPTURE !== '1') return;
  await mkdir('docs/screenshots/final', { recursive: true });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({
    path: `docs/screenshots/final/${name}-${info.project.name}.png`,
    animations: 'disabled', scale: 'css',
  });
}
