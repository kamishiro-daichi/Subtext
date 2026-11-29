import type { Locator, Page } from '@playwright/test';
import { action, button, expect, hear, test } from './browser';

async function reach(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  await expect(target).toBeEnabled();
  for (let index = 0; index < 80; index++) {
    if (await target.evaluate((node) => node === document.activeElement)) {
      const outlined = await target.evaluate((node) => {
        const style = getComputedStyle(node);
        return node.matches(':focus-visible') && style.outlineStyle !== 'none' &&
          Number.parseFloat(style.outlineWidth) > 0 && !['transparent', 'rgba(0, 0, 0, 0)'].includes(style.outlineColor);
      });
      expect(outlined, 'Tab focus must have a visible outline').toBe(true);
      return;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error('Control was not reachable by Tab: ' + await target.textContent());
}

async function expectHitArea(target: Locator): Promise<void> {
  const box = await target.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(box?.width).toBeGreaterThanOrEqual(44);
}

async function activate(page: Page, target: Locator): Promise<void> {
  await reach(page, target);
  await expectHitArea(target);
  await page.keyboard.press('Enter');
}

async function fits(page: Page): Promise<void> {
  const width = page.viewportSize()!.width;
  await expect.poll(() => page.evaluate(() => Math.max(document.documentElement.scrollWidth, window.innerWidth)), {
    timeout: 12_000,
  }).toBeLessThanOrEqual(width + 1);
}

test('keyboard navigation at phone width and the desktop layout viewport at 200% zoom', async ({page}, info) => {
  // A 1280 by 800 display at 200% page zoom has a 640 by 400 CSS viewport.
  if (info.project.name === 'desktop') await page.setViewportSize({width:640, height:400});
  await page.goto('/');
  await expect(page.locator('main.start h1')).toBeVisible();
  await fits(page);
  await activate(page, button(page, 'Try a recorded one'));
  await fits(page);
  await activate(page, button(page, 'Begin'));
  await expect(page.locator('.live-said')).toBeVisible();
  await fits(page);
  await activate(page, page.locator('.recorded-options > summary'));
  await activate(page, button(page, 'Leave'));
  await activate(page, button(page, 'Start a conversation'));
  const notice = page.locator('#participant-confirm');
  await reach(page, notice);
  await expectHitArea(page.locator('label[for="participant-confirm"]'));
  await page.keyboard.press('Space');
  await expect(notice).toBeChecked();
  await activate(page, button(page, 'Start a conversation'));
  await expect(page.getByRole('heading', { name: 'Conversation', level: 1 })).toBeVisible();
  await hear(page, 'Please send the weekend plan by Friday.');
  await expect(page.locator('.ledger .pin-request')).toContainText(/send the weekend plan/i);
  await fits(page);
  await activate(page, button(page, 'End'));
  await expect(page.getByRole('heading', {name: 'Conversation memo'})).toBeVisible();
  await activate(page, button(page, 'Keep'));
  await expect(page.getByRole('heading', { name: 'Records', level: 1 })).toBeVisible();
  const savedPin = page.locator('.record-detail .record-pin-request').filter({ hasText: /send the weekend plan/i });
  await expect(savedPin).toBeVisible();
  await fits(page);
  await activate(page, button(page, 'Skip'));
  await activate(page, action(page, 'What went well').first());
  await expect(page.getByRole('heading', {name:'Conversations that went well'})).toBeVisible();
  await fits(page);
  await activate(page, action(page, 'How you listen').first());
  await expect(page.getByRole('heading', {name:'How you listen'})).toBeVisible();
  await fits(page);
});

test('waterline text and focus colors retain contrast on both surfaces', async ({ page }) => {
  await page.goto('/');
  const ratios = await page.evaluate(() => {
    const tokens = getComputedStyle(document.documentElement);
    const light = (name: string) => {
      const hex = tokens.getPropertyValue('--' + name).trim();
      const channels = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
        .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    };
    return [['surface', 'ink'], ['surface', 'quiet'], ['marker', 'ink'],
      ['deep', 'surface'], ['deep', 'mist'], ['deep-2', 'surface'], ['deep-2', 'mist']]
      .map(([a, b]) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05));
  });
  for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(4.5);
});
