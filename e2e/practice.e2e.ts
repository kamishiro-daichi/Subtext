import everyday from '../data/practice/everyday.en.json' with { type: 'json' };
import work from '../data/practice/en.json' with { type: 'json' };
import { action, advance, assets, audio, button, expect, expectVisualScenesDeferred, replyOutLoud, roomAsset, start, test } from './browser';
import { followRecording } from './recorded';

for (const scenario of [
  { label: /Everyday.*Weekend plans/i, script: everyday },
  { label: /Work.*Team meeting/i, script: work },
]) {
  test(`${scenario.script.rounds[0].id} recorded conversation ends on a memo before its optional questions`, async ({ page }) => {
    await start(page);
    await page.locator('.start-practice').click();
    await page.getByRole('radio', { name: scenario.label }).check();
    await button(page, 'Begin').click();
    await advance(page, page.locator('.live-said .said-line').first());
    await expect(page.locator('.live-glance')).toBeVisible();
    await expect(page.locator('.source-badge')).toBeInViewport();
    await expectVisualScenesDeferred(page);
    if (scenario.script === work) {
      const options = page.locator('.recorded-options > summary');
      await options.click();
      const slower = button(page, 'Slower');
      await slower.click();
      await expect(slower).toHaveAttribute('aria-pressed', 'true');
      await slower.click();
      await expect(slower).toHaveAttribute('aria-pressed', 'false');
      await button(page, 'Show room view').click();
      await expect(page.locator('.practice-room canvas')).toBeVisible();
      await expect.poll(async () => (await assets(page)).some((file) => roomAsset.test(file))).toBe(true);
      await button(page, 'Hide room view').click();
      await expect(page.locator('.practice-room canvas')).toHaveCount(0);
      await options.click();
    }
    await button(page, 'What was that?').click();
    const explanation = page.locator('.explanation');
    await expect(explanation.locator('.explanation-quote')).toBeVisible();
    await explanation.getByRole('button', { name: 'Got it', exact: true }).click();

    const played = await followRecording(page, scenario.script, true);
    const result = await audio(page);
    expect(result.microphoneStarts).toBe(1);
    expect(result.microphoneOpen).toBe(false);
    expect(result.speaking).toBe(false);
    expect([...new Set(result.voices)].sort()).toEqual(['Local Avery', 'Local Rin', 'Local Vale']);
    const bundled = new Set(played.flatMap((round) => round.lines.map((line) => line.text.replaceAll('{name}', 'Sam'))));
    expect(result.utterances.every((line) => bundled.has(line))).toBe(true);

    await button(page, 'Check yourself').click();
    const questions = played.flatMap(({ questions }) => questions);
    expect(questions).toHaveLength(6);
    for (const [index, question] of questions.entries()) {
      const quiz = page.locator('.practice-quiz');
      await expect(quiz.getByRole('heading')).toHaveText(question.question);
      const wrong = question.options[(question.answer + 1) % question.options.length];
      if (index === 0) await replyOutLoud(page, wrong, quiz);
      else await quiz.getByRole('button', { name: question.options[question.answer], exact: true }).click();
      await expect(quiz.locator('.quiz-answer')).toHaveText(question.options[question.answer]);
      await expect(page.locator('.practice-result p').last()).toContainText(/\S/);
      await page.locator('.practice-actionbar .primary').click();
    }
    await expect(page.locator('.conversation-memo')).toBeVisible();
    expect((await audio(page)).microphoneOpen).toBe(false);
    if (scenario.script === everyday) {
      await page.locator('.conversation-memo > details > summary').click();
      await page.locator('.conversation-memo').getByRole('button', {name: 'What went well', exact: true}).click();
      await expect(page.getByRole('heading', { name: 'Conversations that went well' })).toBeVisible();
      await expectVisualScenesDeferred(page);
      await button(page, 'Show comfort zone').click();
      await expect(page.locator('.growth-zone-chart canvas')).toBeVisible();
      await expect.poll(async () => (await assets(page)).some((file) => /\/growth-scene-/.test(file))).toBe(true);
      await button(page, 'Hide comfort zone').click();
      await action(page, 'How you listen').click();
      await expect(page.getByRole('heading', { name: 'How you listen' })).toBeVisible();
    } else {
      await button(page, 'Keep').click();
      await expect(page.locator('.record-detail')).toBeVisible();
    }
  });
}
