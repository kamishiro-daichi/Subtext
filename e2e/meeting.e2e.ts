import { action, assets, audio, button, comfortAsset, expect, hear, roomAsset, screenshot, start, test } from './browser';

async function seedEarlierListening(page: import('@playwright/test').Page): Promise<void> {
  // Fictional repeat listener. Moderate experience with prose and pacing,
  // and several prior misses involving figures. Only local profile data.
  await page.evaluate(async () => {
    const dimensions = ['words', 'figures', 'logic', 'changes', 'pace'];
    const features = ['number', 'name', 'deadline', 'condition', 'correction', 'unknown_word', 'long_sentence', 'question_to_me'];
    const profile = {
      enabled: true,
      paused: false,
      wordLevel: 2,
      listener: {
        means: { m: -1.30, words: 0.20, figures: 0.75, logic: 0.20, changes: 0.10, pace: -0.25 },
        precision: { m: 5, words: 4, figures: 4.5, logic: 4, changes: 4, pace: 4.5 },
        evidence: Object.fromEntries(dimensions.map((dimension) => [dimension, dimension === 'figures'
          ? { misses: 4, directMisses: 4, successes: 6, seen: 24 }
          : { misses: 1, directMisses: 1, successes: 7, seen: 19 }])),
        setup: Object.fromEntries(dimensions.map((dimension) => [dimension, 0])),
        feedback: Object.fromEntries(dimensions.map((dimension) => [dimension, { weakness: 0, strength: 0 }])),
        lastConversationAt: Date.now() - 3_600_000,
      },
      features: Object.fromEntries(features.map((name) => [name, { exposures: 0, misses: 0, events: 0, prior: false, feedback: null }])),
      words: {},
      totals: { lines: 0, misses: 0, asks: 0, flaggedLines: 0, askedLines: 0, flaggedAsked: 0 },
      removed: {},
    };
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('subtext');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction('twin', 'readwrite');
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.objectStore('twin').put(profile, 'profile');
      });
    } finally {
      db.close();
    }
  });
  await page.reload();
  await expect(button(page, 'Try a recorded one')).toBeVisible();
}

test('live help displays each level, identifies the lost part and offers a text repair', async ({ page }, info) => {
  await start(page);
  await seedEarlierListening(page);
  await page.locator('.start-more > summary').click();
  await action(page, 'Settings').click();
  await page.getByLabel('Help', { exact: true }).selectOption('less');
  await button(page, 'Save settings').click();
  await expect(button(page, 'Start a conversation')).toBeEnabled();
  await button(page, 'Start a conversation').click();
  await page.locator('#participant-confirm').check();
  await button(page, 'Start a conversation').click();

  await page.locator('.everything-said').click();
  const ledger = page.locator('.ledger');
  const plain = ledger.locator('[data-help-level="0"]').filter({ hasText: /Ms\. Vale/i });
  await hear(page, 'Ms. Vale, please close the door.');
  await expect(plain).toBeVisible();
  await screenshot(page, info, 'help-h0');

  const glossed = ledger.locator('[data-help-level="2"]').filter({ hasText: /getting late/i });
  await hear(page, "Please tell them it's getting late.");
  await expect(glossed.locator('.row-gloss')).toContainText(/usually means/i);
  expect((await glossed.innerText()).toLowerCase().split("it's getting late").length - 1).toBeLessThanOrEqual(2);
  await expect(glossed.locator('.row-what')).toBeVisible();
  await screenshot(page, info, 'help-h2');

  const restated = ledger.locator('[data-help-level="3"]').filter({ hasText: /only if Legal approves/i });
  await hear(page, 'Please share the estimate by Friday only if Legal approves.');
  const restatement = restated.locator('.row-restatement');
  await expect(restatement).toBeHidden();
  await expect(restated.locator('.row-reason')).toHaveCount(0);
  await expect(restated.locator('.automatic-repair summary')).toBeVisible();
  await screenshot(page, info, 'help-h3');

  await button(page, 'What was that?').click();
  const explanation = page.locator('.explanation');
  await expect(explanation.locator('.explanation-quote')).toContainText('only if Legal approves');
  await expect(explanation.locator('.explanation-meaning')).toBeVisible();
  await expect(explanation.getByRole('button', { name: 'Still lost' })).toBeVisible();
  await screenshot(page, info, 'help-h1');
  await page.locator('.everything-said').click();
  const dateRow = ledger.locator('.pin-request').filter({ hasText: 'only if Legal approves' });
  await dateRow.locator('.row-disclosure > summary').click();
  const part = dateRow.getByRole('button', { name: /^I lost this: the date,/i }).first();
  await part.click();
  await expect(part).toHaveAttribute('aria-pressed', 'true');
  await expect(dateRow.locator('.which-part-help')).toContainText(/date/i);
  await dateRow.locator('.which-part-help').scrollIntoViewIfNeeded();
  await screenshot(page, info, 'which-part');
  const selectedRepair = dateRow.locator('.which-part-repair');
  const repair = selectedRepair.getByRole('button', { name: 'I asked, and got it', exact: true });
  await expect(repair).toBeVisible();
  await expect(selectedRepair.getByRole('button', { name: 'Still lost', exact: true })).toBeVisible();
  await expect(selectedRepair.locator('.repair-phrase')).toContainText('You mean Friday?');
  await repair.scrollIntoViewIfNeeded();
  await repair.click();
  await expect(selectedRepair.locator('.repair-result')).toHaveText('You got it by asking.');
  await screenshot(page, info, 'repair');

  expect((await audio(page)).utterances).toEqual([]);
  expect((await assets(page)).filter((file) => roomAsset.test(file) || comfortAsset.test(file))).toEqual([]);
});

test('demo switches fictional listeners on the same meeting', async ({ page }, info) => {
  await start(page);
  await page.locator('.start-more > summary').click();
  await action(page, 'Play the demo meeting').click();
  const listener = page.getByRole('group', { name: 'Listening as', exact: true });
  await expect(listener.getByRole('button', { name: 'Alex', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.clock.runFor(26_000);
  await page.locator('.everything-said').click();
  const ledger = page.locator('.ledger');
  await expect(ledger.getByText(/burn-down chart/i).first()).toBeVisible();
  const alex = await ledger.innerText();
  const mika = listener.getByRole('button', { name: 'Mika', exact: true });
  await mika.click();
  await expect(mika).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => ledger.innerText()).not.toEqual(alex);
  await screenshot(page, info, 'demo-mika');
  const you = listener.getByRole('button', { name: 'You', exact: true });
  await you.click();
  await expect(you).toHaveAttribute('aria-pressed', 'true');
  expect((await audio(page)).microphoneStarts).toBe(0);
  expect((await assets(page)).filter((file) => roomAsset.test(file) || comfortAsset.test(file))).toEqual([]);
});
