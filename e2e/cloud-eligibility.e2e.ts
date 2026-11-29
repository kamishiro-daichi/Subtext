import { messages } from '../src/i18n';
import { practiceMessages } from '../src/i18n/practice';
import { practiceRecapMessages } from '../src/i18n/practice-recap';
import { button, expect, test } from './browser';

for (const lang of ['en', 'ja'] as const) {
  test.describe('First launch with configured cloud in ' + lang, () => {
    test.use({ locale: lang === 'en' ? 'en-US' : 'ja-JP', baseURL: 'http://127.0.0.1:4188' });
    test('starts in the browser language and sends nothing before both eligibility answers', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('main.start h1')).toHaveText(messages[lang].startTitle);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await page.locator('.start-practice').click();
      const sheet = page.getByRole('dialog');
      const acceptPractice = sheet.getByRole('button', { name: practiceRecapMessages[lang].agree, exact: true });
      await expect(acceptPractice).toBeDisabled();
      await sheet.locator('#cloud-age').check();
      await expect(acceptPractice).toBeDisabled();
      await sheet.getByRole('button', { name: practiceRecapMessages[lang].decline }).click();
      await button(page, practiceMessages[lang].leave).click();
      await page.locator('.start-more > summary').click();
      await page.locator('a[href="#term-hints"]').click();
      await page.locator('.hint-query').fill('unlistedword');
      await button(page, messages[lang].hintSearch).click();
      await button(page, messages[lang].hintAsk).click();
      const acceptTerm = sheet.getByRole('button', { name: messages[lang].hintAsk });
      await expect(sheet.locator('#cloud-age')).not.toBeChecked();
      await sheet.locator('#cloud-region').check();
      await expect(acceptTerm).toBeDisabled();
      await sheet.getByRole('button', { name: messages[lang].cancel }).click();
      await expect(sheet).toHaveCount(0);
      // The shared browser fixture asserts zero external requests, including Remote Config.
    });
  });
}
