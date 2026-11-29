import { button, expect, screenshot, start, test } from './browser';

test('each scenario has a left-aligned radio and a clickable label on the same row', async ({ page }, info) => {
  await start(page);
  await button(page, 'Try a recorded one').click();
  const picker = page.getByRole('group', { name: 'Choose a conversation' });
  await expect(picker.getByRole('radio')).toHaveCount(2);
  const startX = await picker.evaluate((node) => node.getBoundingClientRect().left);
  for (const label of await picker.locator('label').all()) {
    const radio = label.getByRole('radio');
    const control = (await radio.boundingBox())!;
    const text = (await label.locator('span').boundingBox())!;
    expect(control.width).toBe(24);
    expect(control.height).toBe(24);
    expect(Math.abs(control.x - startX)).toBeLessThan(2);
    expect(text.x - control.x - control.width).toBeLessThanOrEqual(12);
    expect(text.x).toBeGreaterThan(control.x + control.width);
    expect(Math.abs(text.y + text.height / 2 - control.y - control.height / 2)).toBeLessThan(2);
    expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await label.locator('span').click();
    await expect(radio).toBeChecked();
  }
  await picker.getByRole('radio').first().check();
  await screenshot(page, info, 'scenario-picker');
});
