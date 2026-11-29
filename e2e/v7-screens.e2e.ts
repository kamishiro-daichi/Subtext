import everyday from '../data/practice/everyday.en.json' with { type: 'json' };
import { messages } from '../src/i18n';
import { memoMessages } from '../src/i18n/memo';
import { practiceMessages } from '../src/i18n/practice';
import { audio, button, expect, test } from './browser';
import { followRecording } from './recorded';
import { setupLanguage, wordBudget } from './v7-reading';

for (const locale of ['en', 'ja'] as const) {
  test(`a fresh ${locale} visitor can finish a recorded conversation using timed lines and taps`, async ({ page }, info) => {
    const budget = wordBudget(page, locale, info);
    await setupLanguage(page, locale);
    await page.evaluate(() => { window.speechSynthesis.getVoices = () => []; });
    await expect(page.locator('.setup-view')).toHaveCount(0);
    await page.clock.pauseAt(new Date('2026-11-22T17:01:00Z'));
    await page.locator('#start-conversation-language').selectOption('en');
    await expect(page.locator('#start-listening')).toBeEnabled();
    // +3 words (en) and +2 (ja) for the interpreter, now the main action.
    const startLimit = locale === 'ja' ? 41 : 34;
    // The example scene and the one-line footer of facts are not steps the visitor has to read to begin.
    const aside = ['.start-sample', '.start-about'];
    await budget.screen('Start', startLimit, aside);
    await page.locator('#start-conversation-language').selectOption('ja');
    await page.locator('#start-listening').click();
    await expect(page.locator('.speech-reason')).toContainText(messages[locale].speechDisabled);
    await budget.screen('Start without local recognition', startLimit + 5, aside);
    await page.locator('.start-practice').click();
    await expect(page.getByRole('radio')).toHaveCount(2);
    await budget.screen('Recorded conversation intro', 15, ['.practice-scenarios label']);
    await button(page, practiceMessages[locale].begin).click();
    await followRecording(page, everyday);
    const result = await audio(page);
    expect(result.utterances).toEqual([]);
    expect(result.microphoneStarts).toBe(0);
    await button(page, memoMessages[locale].remove).click();
    await expect(page.locator('main.start')).toBeVisible();
    await budget.report();
  });
}
