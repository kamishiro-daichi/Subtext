import { audio, button, expect, hear, start, test } from './browser';

test('repairs a phrase, a low-confidence date and an empty recognition using only text', async ({ page }) => {
  await start(page);
  await page.locator('#start-listening').click();
  await page.locator('#participant-confirm').check();
  await button(page, 'Start a conversation').click();
  const explanation = page.locator('.explanation');
  for (const { text, confidence, kind, question } of [
    { text: "I'll see if I can make it.", confidence: 0.96, kind: 'offer', question: 'So you might not make it?' },
    { text: 'On Wednesday.', confidence: 0.1, kind: 'restricted', question: 'Sorry, by when was that?' },
    { text: '', confidence: 0, kind: 'open', question: 'Sorry, could you say that another way?' },
  ]) {
    await hear(page, text, confidence);
    await page.locator('.rewind-button').click();
    await explanation.getByRole('button', { name: 'Still lost', exact: true }).click();
    const repair = explanation.locator('.explanation-repair .repair');
    await expect(repair).toHaveAttribute('data-kind', kind);
    await expect(repair.locator('blockquote')).toHaveText(question);
    await repair.getByRole('button', { name: 'I asked, and got it' }).click();
    await expect(repair.locator('[role="status"]')).toHaveText('You got it by asking.');
    await page.locator('.rewind-button').click();
  }
  expect((await audio(page)).utterances).toEqual([]);
});
