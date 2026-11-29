import type { Locator } from '@playwright/test';
import { expect } from './browser';

/** Measure each rendered text fragment, including both halves of a wrapped inline link. */
export async function expectNaturalLines(paragraph: Locator): Promise<void> {
  const lines = await paragraph.evaluate((node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const rows: { top: number; bottom: number; text: string }[] = [];
    const range = document.createRange();
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const value = text.textContent ?? '';
      for (let index = 0; index < value.length; index++) {
        if (!value[index].trim()) continue;
        range.setStart(text, index);
        range.setEnd(text, index + 1);
        const { top, bottom, width } = range.getBoundingClientRect();
        if (!width) continue;
        let row = rows.find((part) => Math.abs(part.top - top) <= 2);
        if (!row) {
          row = { top, bottom, text: '' };
          rows.push(row);
        }
        row.bottom = Math.max(row.bottom, bottom);
        row.text += value[index];
      }
    }
    return rows.map(({ top, bottom, text }) => ({ height: bottom - top, text }));
  });
  expect(lines.length).toBeGreaterThan(1);
  for (const line of lines) expect(line.text).not.toMatch(/^[,.!?;:)\]。！？、]/u);
  const heights = lines.map((line) => line.height);
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(2);
}
