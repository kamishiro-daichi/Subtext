import { messages } from '../src/i18n';
import { button, expect, hear, test } from './browser';
import { setupLanguage } from './v7-reading';

test('a long line for you stays inside the glance area', async ({ page }) => {
  await setupLanguage(page, 'en');
  await page.locator('#start-listening').click();
  await page.locator('#participant-confirm').check();
  await button(page, messages.en.startConversation).click();
  await hear(page, 'Please send the updated vendor estimate to the whole team before the meeting.');
  const value = page.locator('.glance-card[data-kind="asked"] .glance-value');
  await expect(value).toHaveAttribute('data-type', 'words');
  await expect(value).toHaveCSS('font-size', '30px');
  await page.evaluate(() => document.fonts.ready);
  const box = (await value.boundingBox())!;
  const scroller = (await page.locator('.live-scroller').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(scroller.y + scroller.height + 1);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(await value.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
});
