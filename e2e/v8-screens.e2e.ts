import { mkdir } from 'node:fs/promises';
import type { Page, TestInfo } from '@playwright/test';
import { messages } from '../src/i18n';
import { repairCopy } from '../src/i18n/repair';
import { action, audio, button, expect, hear, test } from './browser';
import { type Locale, setupLanguage } from './v7-reading';

async function capture(page: Page, info: TestInfo, locale: Locale, screen: string) {
  await page.evaluate(() => document.fonts.ready);
  const { width, height } = page.viewportSize()!;
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  if (process.env.V8_CAPTURE !== '1') return;
  const folder = 'docs/screenshots/v8';
  await mkdir(folder, { recursive: true });
  const path = `${folder}/${screen}-${locale}-${width}x${height}.png`;
  await page.screenshot({ path, animations: 'disabled', scale: 'css' });
  await info.attach(screen, { path, contentType: 'image/png' });
}

for (const locale of ['en', 'ja'] as const) {
  test(`a conversation goes from changed plans to a repair and a memo in ${locale}`, async ({ page }, info) => {
    const t = messages[locale];
    const repair = repairCopy[locale];
    await setupLanguage(page, locale);
    await expect(page.locator('#start-listening')).toBeVisible();
    await page.clock.pauseAt(new Date('2026-11-22T17:01:00Z'));
    await capture(page, info, locale, 'start');

    // Set the listener's fictional name through the same form used on the device.
    await page.locator('.start-more > summary').click();
    await action(page, t.settings).click();
    await page.locator('#own-name').fill('Sam');
    await page.locator('#registered-names').fill('Priya');
    await button(page, t.saveSettings).click();

    // The conversation is in English in both interface languages.
    await page.locator('#start-conversation-language').selectOption('en');
    await page.locator('#start-listening').click();
    await page.locator('#participant-confirm').check();
    await button(page, t.startConversation).click();
    for (const line of [
      'Priya will book the hall.', 'Dinner costs $25 each.', 'Sam, please pick up the cake.',
      'The dinner is at 7:00 p.m.', 'Actually, make that 7:30 p.m.',
    ]) {
      await hear(page, line);
      await expect(page.locator('.live-said')).toContainText(line);
      await page.clock.runFor(1_500);
    }
    const glance = page.locator('.live-glance');
    await expect(glance.locator('.glance-card')).toHaveCount(3);
    await expect(glance.locator('del')).toBeVisible();
    await expect(glance).toContainText('$25');
    await capture(page, info, locale, 'during');

    // The prior correction has left the rewind window.
    await page.clock.runFor(31_000);
    await hear(page, 'We hope you can join us.');
    await page.clock.runFor(1_000);
    const phrase = "I'll see if I can make it";
    await hear(page, phrase + '.');
    await page.clock.runFor(4_000);
    await button(page, t.rewind).click();
    const explanation = page.locator('.explanation');
    await expect(explanation.locator('.explanation-quote')).toContainText(phrase);
    await expect(explanation.locator('.explanation-meaning')).toBeVisible();
    if (locale === 'ja') {
      await explanation.locator('.translation-toggle').click();
      await expect(explanation.locator('.row-translation-text')).toHaveAttribute('lang', 'ja');
    }
    await capture(page, info, locale, 'explanation');

    await explanation.getByRole('button', { name: repair.stillLost, exact: true }).click();
    const question = explanation.locator('.explanation-repair');
    await expect(question).toBeVisible();
    await capture(page, info, locale, 'repair');
    await question.getByRole('button', { name: repair.gotIt, exact: true }).click();

    await button(page, t.stopSave).click();
    const memo = page.locator('.conversation-memo');
    await expect(memo.locator('.memo-entry').first()).toBeVisible();
    await expect(memo).toContainText('$25');
    await expect(memo).toContainText(phrase);
    await expect(memo.locator('.memo-actions')).toBeVisible();
    await capture(page, info, locale, 'memo');
    expect((await audio(page)).utterances).toEqual([]);
  });
}
