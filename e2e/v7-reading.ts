import { mkdir } from 'node:fs/promises';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect } from './browser';

export type Locale = 'en' | 'ja';

// Count screen copy, including controls below the fold. Hidden explanations,
// speech, pins and names are not screen instructions. The shared brand/source
// bar is measured separately because the design budgets describe each main.
const conversationContent = [
  '.said', '.row-what', '.row-who', '.row-when', '.row-gloss', '.row-kind-label',
  '.row-kind time', '.row-speaker', '.speaker-name', '.practice-caption',
  '.caption-text bdi:not(.caption-waiting)',
];

export async function visibleWords(root: Locator, locale: Locale, omit: string[] = []) {
  return root.evaluate((element, { locale, omit }) => {
    const pieces: string[] = [];
    const ignored = ['script', 'style', 'svg', '.sr-only', ...omit].join(', ');
    function collect(node: Node): void {
      if (node instanceof Text) {
        const range = document.createRange();
        range.selectNodeContents(node);
        if (node.data.trim() && [...range.getClientRects()].some((rect) => rect.width && rect.height)) {
          pieces.push(node.data.trim());
        }
        return;
      }
      if (!(node instanceof Element) || node.matches(ignored)) return;
      if (getComputedStyle(node).display !== 'contents' && !node.checkVisibility({
        opacityProperty: true, visibilityProperty: true,
      })) return;
      if (node instanceof HTMLSelectElement) {
        pieces.push(...Array.from(node.selectedOptions, (option) => option.label));
      } else if (node instanceof HTMLInputElement && ['text', 'search'].includes(node.type)) {
        pieces.push(node.value || node.placeholder);
      } else if (node instanceof HTMLDetailsElement && !node.open) {
        const summary = node.querySelector(':scope > summary');
        if (summary) collect(summary);
      } else {
        for (const child of node.childNodes) collect(child);
      }
    }
    collect(element);
    const text = pieces.join(' ');
    const words = Array.from(new Intl.Segmenter(locale, { granularity: 'word' }).segment(text))
      .filter((part) => part.isWordLike).length;
    return { words, text };
  }, { locale, omit });
}

export function wordBudget(page: Page, locale: Locale, info: TestInfo) {
  const counts: Record<string, number> = {};
  return {
    async screen(name: string, max: number, exceptions: string[] = []) {
      const { words, text } = await visibleWords(page.locator('main'), locale, [
        ...conversationContent, '.source-badge', ...exceptions,
      ]);
      counts[name] = words;
      expect.soft(words, `${locale} ${name}, limit ${max}: ${text}`).toBeLessThanOrEqual(max);
    },
    async part(name: string, locator: Locator, max: number) {
      const { words, text } = await visibleWords(locator, locale);
      counts[name] = words;
      expect.soft(words, `${locale} ${name}, limit ${max}: ${text}`).toBeLessThanOrEqual(max);
    },
    async rowFeedback(rows: Locator) {
      for (const [index, row] of (await rows.all()).entries()) {
        const reasons = row.locator('.row-reason:visible');
        expect(await reasons.count()).toBeLessThanOrEqual(1);
        let words = 0;
        // A repair can be nested inside the restatement. Count it once.
        const feedback = row.locator('.row-reason, .row-gloss, .row-restatement, .automatic-repair:not(.row-restatement *)');
        for (const part of await feedback.all()) words += (await visibleWords(part, locale)).words;
        counts['Round 3 help, row ' + (index + 1)] = words;
      }
    },
    async report() {
      console.log(`Screen words ${locale} ${info.project.name}: ${JSON.stringify(counts)}`);
      await info.attach('screen-words', { body: JSON.stringify(counts, null, 2), contentType: 'application/json' });
    },
  };
}

export async function setupLanguage(page: Page, locale: Locale) {
  await page.addInitScript((language) => {
    Object.defineProperty(navigator, 'languages', { value: [language] });
  }, locale === 'ja' ? 'ja-JP' : 'en-US');
  await page.goto('/');
  await expect(page.locator('main.start')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

export async function captureV7(page: Page, info: TestInfo, locale: Locale, screen: string) {
  await page.evaluate(() => document.fonts.ready);
  const { width, height } = page.viewportSize()!;
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  if (process.env.V7_CAPTURE !== '1') return;
  const folder = 'docs/screenshots/v7';
  await mkdir(folder, { recursive: true });
  const path = `${folder}/${screen}-${locale}-${width}x${height}.png`;
  await page.screenshot({ path, animations: 'disabled', scale: 'css' });
  await info.attach(screen, { path, contentType: 'image/png' });
}
