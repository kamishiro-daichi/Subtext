import type { Page } from '@playwright/test';
import { advance, expect, replyOutLoud } from './browser';

export interface RecordedRound {
  id: string;
  lines: { addressed?: boolean; replies?: string[]; text: string }[];
  questions: { question: string; options: string[]; answer: number }[];
}

export interface RecordedScript {
  rounds: RecordedRound[];
  round3: { variants: RecordedRound[] };
}

// Each recording has two fixed sections and one of two possible endings.
// Follow the reply the listener actually sees, then use that ending's questions.
export async function followRecording(page: Page, script: RecordedScript, spokenReply = false) {
  const played: RecordedRound[] = [];
  for (const possible of [[script.rounds[0]], [script.rounds[1]], script.round3.variants]) {
    const band = page.locator('.asked');
    const candidates = possible.map((round) => {
      const line = round.lines.find((line) => line.addressed);
      if (!line?.replies?.length) throw new Error('Missing scripted reply in ' + round.id);
      return { round, label: line.replies[0], control: band.getByRole('button', { name: line.replies[0], exact: true }) };
    });
    const available = candidates.map(({ control }) => control).reduce((a, b) => a.or(b));
    await advance(page, available);
    await expect(page.locator('.practice-quiz')).toHaveCount(0);
    await expect(page.locator('.live-said')).toBeVisible();
    const reply = (await Promise.all(candidates.map(async (candidate) =>
      await candidate.control.isVisible() ? candidate : undefined))).find(Boolean);
    if (!reply) throw new Error('No reply matches the current recording.');
    if (spokenReply && played.length === 0) await replyOutLoud(page, reply.label, band);
    else await reply.control.click();
    played.push(reply.round);
  }
  await advance(page, page.locator('.conversation-memo'));
  await expect(page.locator('.practice-quiz')).toHaveCount(0);
  await expect(page.locator('.memo-entry').first()).toBeVisible();
  return played;
}
