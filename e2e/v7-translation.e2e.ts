import { readFileSync } from 'node:fs';
import { messages } from '../src/i18n';
import { action, button, expect, hear, test } from './browser';
import { expectNaturalLines } from './ledger-lines';
import { captureV7, setupLanguage, visibleWords } from './v7-reading';

const dictionary: { term: string; ja?: string }[] = JSON.parse(
  readFileSync(new URL('../data/dict/en.json', import.meta.url), 'utf8'),
);
const phrase = "It's getting late";
const meaning = dictionary.find((entry) => entry.term === phrase)?.ja;

for (const locale of ['en', 'ja'] as const) {
  test(`the ledger opens its Japanese dictionary meaning in the ${locale} interface`, async ({ page }, info) => {
    await setupLanguage(page, locale);
    if (locale === 'en') {
      await page.locator('.start-more > summary').click();
      await action(page, messages.en.settings).click();
      await page.locator('#my-language').selectOption('ja');
      await button(page, messages.en.saveSettings).click();
    }

    await page.locator('#start-listening').click();
    await page.locator('#participant-confirm').check();
    await button(page, messages[locale].startConversation).click();
    await hear(page, 'We meet at 7:00 p.m.');
    await hear(page, 'Actually, make that 7:30 p.m.');
    await hear(page, 'The cost is 25 dollars.');
    await hear(page, `Please tell them: ${phrase}.`);
    await expect(page.locator('.live-all')).toBeHidden();
    await expect(page.locator('.said-line')).toHaveCount(2);
    const cards = page.locator('.live-glance .glance-card');
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(0)).toHaveAttribute('data-kind', 'changed');
    await expect(cards.nth(0).locator('del')).toContainText('7:00');
    await expect(cards.nth(0).locator('.glance-value')).toHaveCSS('font-size', '54px');
    await expect(cards.nth(1)).toHaveAttribute('data-kind', 'asked');
    await expect(cards.nth(2)).toHaveAttribute('data-kind', 'money');
    const previous = cards.nth(0).locator('del');
    await expect(previous).toHaveCSS('color', await previous.evaluate((node) => getComputedStyle(node.parentElement!).color));
    await expect(previous).toHaveCSS('text-decoration-color', await previous.evaluate((node) => getComputedStyle(node).color));
    const last = await cards.last().boundingBox();
    const scroller = await page.locator('.live-scroller').boundingBox();
    const actionBox = await page.locator('.rewind-button').boundingBox();
    expect(last!.y + last!.height).toBeLessThanOrEqual(scroller!.y + scroller!.height + 1);
    expect(actionBox!.y + actionBox!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await page.locator('.rewind-button').click();
    const marked = page.locator('.explanation-quote mark');
    await expect(marked).toHaveCSS('display', 'inline');
    expect(await marked.evaluate((node) => getComputedStyle(node, '::before').content)).toBe('none');
    await page.locator('.everything-said').click();
    const row = page.locator('.ledger .pin-request');
    await expect(row).toContainText(phrase);
    const count = await visibleWords(row, locale);
    console.log(`Live row words ${locale} ${info.project.name}: ${count.words}`);
    await info.attach('live-row-words', {
      body: JSON.stringify(count), contentType: 'application/json',
    });
    const control = row.locator('.translation-toggle');
    if (!await control.isVisible()) await row.locator('.row-disclosure > summary').click();
    await control.click();
    await expect(control).toHaveAttribute('aria-expanded', 'true');
    expect(meaning, 'The test phrase must have an authored Japanese gloss.').toBeTruthy();
    const gloss = row.locator('.row-translation-text');
    await expect(gloss).toHaveText(meaning!);
    await expect(gloss).toHaveAttribute('lang', 'ja');
    await gloss.scrollIntoViewIfNeeded();
    await captureV7(page, info, locale, 'in-japanese');
    await hear(page, 'Please ask everyone at the other table if we should call it a night?');
    const phraseRow = page.locator('.ledger .row').filter({ has: page.locator('.row-what .term-inline', { hasText: /call it a night/i }) }).first();
    const inline = phraseRow.locator('.row-what .term-inline', { hasText: /call it a night/i });
    await expect(inline).toHaveCSS('display', 'inline');
    await expect(inline).toHaveCSS('min-height', '0px');
    if (info.project.name === 'phone') await expectNaturalLines(phraseRow.locator('.row-what'));
    await phraseRow.locator('.row-disclosure > summary').click();
    const alternate = phraseRow.locator('.row-original-panel .term-link', { hasText: /call it a night/i });
    await expect(alternate).toBeVisible();
    const target = await alternate.boundingBox();
    expect(target?.height).toBeGreaterThanOrEqual(44);
    expect(target?.width).toBeGreaterThanOrEqual(44);
    await alternate.click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
}
