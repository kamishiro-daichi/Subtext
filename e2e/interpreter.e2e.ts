import { stagedTranslations, translatedDraftRequest, translatedMeeting } from '../tests/fixtures/staged-interpreter';
import type { Page } from '@playwright/test';
import { button, expect, hear, test } from './browser';

// The browser's own translator is a desktop feature, so these run at desktop width only (see playwright.config.ts). The translator is staged:
// speech comes from the shared audio stub, and every other step is the production interpreter.

test.beforeEach(async ({ page }) => {
  await page.addInitScript((table) => {
    Object.defineProperty(window, 'Translator', { configurable: true, value: {
      availability: async () => 'available',
      create: async () => ({ translate: async (text: string) => table[text.trim().toLowerCase()] ?? text, destroy() {} }),
    } });
  }, stagedTranslations);
  await page.goto('/');
});

/** Opens the interpreter from the start screen, with the language the sheet offers unless one is chosen. */
async function startInterpreter(page: Page, showIn?: string): Promise<void> {
  await button(page, 'Follow a conversation').click();
  if (showIn) await page.locator('#interpreter-target').selectOption(showIn);
  await page.locator('dialog[open] button.primary').click();
  await expect(page.locator('.interpreter')).toBeVisible();
}

const says = (page: Page) => page.locator('.interpreter-reply .reply-say');

test('replies and a read-back of the time appear before the translation does', async ({ page }) => {
  await startInterpreter(page, 'ja');
  await hear(page, 'could you send me the draft by friday at 3 pm');
  await expect(says(page).filter({ hasText: 'Just to check: Friday at 3 pm, right?' })).toBeVisible();
  await expect(says(page).filter({ hasText: 'Sure, I can do that.' })).toBeVisible();
  await expect(page.locator('.turn-meaning')).toHaveText('Translating…');
  await page.clock.runFor(2000);
  await expect(page.locator('.turn-meaning')).toHaveText(translatedDraftRequest);
  await page.locator('.interpreter-reply', { hasText: 'Just to check' }).click();
  await expect(page.locator('.show-say')).toHaveText('Just to check: Friday at 3 pm, right?');
});

test('a corrected time is read back as the new time and the one it replaced', async ({ page }) => {
  await startInterpreter(page, 'ja');
  await hear(page, "let's meet at 3 pm actually make it 3:30 pm");
  await expect(says(page).filter({ hasText: 'Just to check: 3:30 pm, not 3 pm, right?' })).toBeVisible();
  await page.clock.runFor(2000);
  await expect(page.locator('.turn-meaning')).toHaveText(translatedMeeting);
});

test('plain English is the default: the line is explained at once and nothing is translated', async ({ page }) => {
  await startInterpreter(page);
  await hear(page, 'could you send me the draft by friday at 3 pm');
  await expect(page.locator('.turn-meaning')).toHaveText('They\u2019re asking you to do something. Remember: Friday at 3 pm.');
  await expect(page.locator('.interpreter-reply', { hasText: 'Just to check: Friday at 3 pm, right?' }).locator('.reply-means'))
    .toHaveText('Checks that you heard it right.');
  await expect(page.locator('.interpreter-reply', { hasText: 'Sure, I can do that.' }).locator('.reply-means')).toHaveText('Says yes.');
  await expect(page.getByText('Translating\u2026')).toHaveCount(0);
});

test('an expression in the line is explained in plain words', async ({ page }) => {
  await startInterpreter(page);
  await hear(page, 'that is a bit pricey for me');
  await expect(page.locator('.turn-hint')).toContainText('often means: that costs more than I want to spend');
});

test('a line can be typed in and is read like one that was heard', async ({ page }) => {
  await startInterpreter(page);
  await page.getByText('Type what they said').click();
  await page.getByLabel('Write the line you heard').fill('Are you free on Friday at 7 pm?');
  await page.getByLabel('Write the line you heard').press('Enter');
  await expect(page.locator('.turn-said')).toHaveText('Are you free on Friday at 7 pm?');
  await expect(page.locator('.turn-meaning')).toHaveText('They\u2019re asking you a question. Remember: Friday at 7 pm.');
});

/** Stages the browser's tab picker: `withSound` is whether the user left "Also share tab audio" on. */
async function stageTabPicker(page: Page, withSound: boolean): Promise<void> {
  await page.evaluate((sound) => {
    const tracks = sound ? new AudioContext().createMediaStreamDestination().stream.getAudioTracks() : [];
    Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { configurable: true, value: async () => ({
      getVideoTracks: () => [], getAudioTracks: () => tracks,
    }) });
  }, withSound);
}

test('a call in another tab can be followed: its sound is heard on the device', async ({ page }) => {
  await stageTabPicker(page, true);
  await button(page, 'Follow a conversation').click();
  await page.locator('#interpreter-source').selectOption('tab');
  await expect(page.getByText('keep “Also share tab audio” on. The sound becomes text on this device.')).toBeVisible();
  await page.locator('dialog[open] button.primary').click();
  await expect(page.locator('.interpreter')).toBeVisible();
  await hear(page, 'could you send me the draft by friday at 3 pm');
  await expect(says(page).filter({ hasText: 'Just to check: Friday at 3 pm, right?' })).toBeVisible();
});

test('a tab shared without its sound is explained, and nothing starts', async ({ page }) => {
  await stageTabPicker(page, false);
  await button(page, 'Follow a conversation').click();
  await page.locator('#interpreter-source').selectOption('tab');
  await page.locator('dialog[open] button.primary').click();
  await expect(page.getByText('That tab was shared without its sound.')).toBeVisible();
  await expect(page.locator('.interpreter')).toHaveCount(0);
});

test('a video is followed with a list that stays: what was said to remember, and what to do', async ({ page }) => {
  await stageTabPicker(page, true);
  await button(page, 'Follow a conversation').click();
  await page.locator('#interpreter-source').selectOption('video');
  await page.locator('dialog[open] button.primary').click();
  await expect(page.locator('.session-state')).toHaveText('Following the video');
  await expect(page.getByText('Times, dates, amounts and things you are told to do will stay here.')).toBeVisible();
  await hear(page, 'the assignment is due on friday at 3 pm');
  await page.clock.runFor(1500);
  await hear(page, 'please read chapter two before the next class');
  await page.clock.runFor(1500);
  await hear(page, 'so that is the general idea');
  const kept = page.locator('.interpreter-reply');
  await expect(kept).toHaveCount(2);
  // Each item keeps the place where it first appeared: the first thing said stays first.
  await expect(kept.nth(0).locator('.reply-say')).toHaveText('Friday at 3 pm');
  await expect(kept.nth(0).locator('.reply-means')).toHaveText('the assignment is due on friday at 3 pm');
  await expect(kept.nth(1).locator('.reply-say')).toHaveText('please read chapter two before the next class');
  await expect(page.getByText('Could you speak more slowly, please?')).toHaveCount(0);
});

test('a kept item can be hidden, said from memory and checked, and the small turning words are kept', async ({ page }) => {
  await stageTabPicker(page, true);
  await button(page, 'Follow a conversation').click();
  await page.locator('#interpreter-source').selectOption('video');
  await page.locator('dialog[open] button.primary').click();
  await hear(page, "you can't submit it after friday at 3 pm");
  const kept = page.locator('.interpreter-reply');
  await expect(kept.locator('.reply-kind')).toHaveText(['Not', 'Said']);
  await expect(kept.nth(0).locator('.reply-say')).toHaveText("can't submit");
  await kept.nth(1).click();
  await expect(kept.nth(1).locator('.reply-say')).toHaveText('＿＿＿');
  await expect(kept.nth(1).locator('.reply-means')).toHaveText("you can't submit it after ＿＿＿");
  await kept.nth(1).click();
  await expect(kept.nth(1).locator('.reply-say')).toHaveText('Friday at 3 pm');
});

test('the deck has cards for when nothing was asked: keep going, pause, change the subject, end', async ({ page }) => {
  await startInterpreter(page);
  await hear(page, 'i went to italy last month');
  await page.getByText('Keep it going, pause, change the subject, or end').click();
  const cards = page.locator('.interpreter-card');
  await expect(cards.locator('.reply-say')).toHaveText([
    'I see. Thanks for telling me.', 'Could you tell me more about it?', 'Could you give me a moment to think?',
    'By the way, can I ask you about something else?', 'I need to go now. It was nice talking to you.',
  ]);
  await expect(cards.nth(4).locator('.reply-means')).toHaveText('Ends the conversation politely.');
  await cards.nth(3).click();
  await expect(page.locator('.show-say')).toHaveText('By the way, can I ask you about something else?');
});

test('a missing speech pack can be downloaded from the sheet, and listening then starts', async ({ page }) => {
  await page.evaluate(() => {
    const recognition = (window as unknown as { SpeechRecognition: { available(): Promise<string>; install?(): Promise<boolean> } }).SpeechRecognition;
    let installed = false;
    recognition.available = async () => installed ? 'available' : 'downloadable';
    recognition.install = async () => { installed = true; return true; };
  });
  await button(page, 'Follow a conversation').click();
  await expect(page.getByText('the speech pack for this language')).toBeVisible();
  await page.getByRole('button', { name: 'Download the speech pack' }).click();
  await expect(page.locator('#interpreter-source')).toBeVisible();
  await page.locator('dialog[open] button.primary').click();
  await hear(page, 'see you at 3 pm');
  await expect(page.locator('.turn-said')).toHaveText('see you at 3 pm');
});

test('a conversation keeps what was said so far, so the first half need not be held in mind', async ({ page }) => {
  await startInterpreter(page);
  await expect(page.getByText('Kept so far in this conversation')).toBeHidden();
  await hear(page, "you can't submit it after friday at 3 pm");
  await page.clock.runFor(1500);
  await hear(page, 'bring your id unless you already registered');
  await page.getByText('Kept so far in this conversation').click();
  await expect(page.locator('.interpreter-sofar-list li')).toHaveText([
    'Only if: unless you already registered', 'Not: can’t submit', 'Said: Friday at 3 pm',
  ].map((text) => text.replace('’', "'")));
});
