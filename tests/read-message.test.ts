// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import type { CloudReview } from '../src/ai';
import { messages } from '../src/i18n';
import { messagePins } from '../src/ui/message-analysis';
import { pasteView } from '../src/ui/paste';

const copy = messages.en;
const now = new Date(2026, 10, 21, 12);
const reviewMessage = "Let's circle back on the Q3 deliverables EOD Thu, pls make sure the deck is aligned w/ legal before we socialize it.";

afterEach(() => { document.body.replaceChildren(); });

function view(overrides: Partial<Parameters<typeof pasteView>[0]> = {}) {
  const openSettings = vi.fn();
  const onTerm = vi.fn();
  const ownCloud = vi.fn(async (_review: CloudReview) => null);
  const main = pasteView({
    copy, lang: 'en', uiLanguage: 'en', context: { now }, bullets: false, annotateHardWords: false,
    ownDevice: async () => null, ownCloud, deviceAvailable: async () => false,
    cloudBlock: async () => 'disabled', openSettings, onSource: vi.fn(), onTerm, ...overrides,
  });
  document.body.append(main);
  const button = (text: string) => [...main.querySelectorAll('button')].find((node) => node.textContent === text);
  function setText(text: string) {
    const draft = main.querySelector<HTMLTextAreaElement>('#paste-message')!;
    draft.value = text;
    draft.dispatchEvent(new Event('input', { bubbles: true }));
  }
  return { main, button, openSettings, onTerm, ownCloud, setText };
}

it('keeps the reviewed message verbatim and finds the request, catch, calendar deadline and in-place hints', () => {
  const ui = view();
  ui.setText(reviewMessage);
  ui.button(copy.readAction)!.click();
  const original = ui.main.querySelector('.pasted-original')!;
  expect(original.textContent).toBe(reviewMessage);
  const terms = [...original.querySelectorAll('button')];
  expect(terms.every((term) => term.classList.contains('term-inline'))).toBe(true);
  expect(terms.map((el) => el.textContent)).toEqual(['circle back', 'deliverables', 'EOD', 'pls', 'deck', 'aligned', 'w/', 'socialize']);
  terms.find((term) => term.textContent === 'aligned')!.click();
  expect(ui.onTerm).toHaveBeenCalledWith('Align', expect.any(HTMLButtonElement));
  const rows = [...ui.main.querySelectorAll('.analysis-list > li')];
  expect(rows.map((row) => row.firstElementChild?.textContent)).toEqual([copy.pinDeadline, copy.pinRequest]);
  const [deadline, request] = rows;
  expect(deadline.querySelector('.row-what')?.textContent).toBe('Circle back on the Q3 deliverables');
  expect(deadline.querySelector('mark')?.textContent).toBe('EOD Thu');
  expect(deadline.querySelector('time')?.getAttribute('datetime')).toBe('2026-11-26');
  expect(request.querySelector('.row-what')?.firstChild?.textContent?.trim()).toBe('Make sure the deck is aligned with Legal');
  expect(request.querySelector('.catch')?.textContent).toBe('before we socialize it');
  expect(request.querySelector('mark, time')).toBeNull();
  expect(messagePins(reviewMessage, 'en', { now }).map(({ evidence }) => evidence)).toEqual([
    "Let's circle back on the Q3 deliverables EOD Thu",
    'pls make sure the deck is aligned w/ legal before we socialize it.',
  ]);
});

it.each([
  ['Please review the schedule w/ finance before you book the room.', 'Review the schedule with Finance before you book the room', 'before you book the room'],
  ['Pls check the sandbox after we load the fixtures.', 'Check the sandbox after we load the fixtures', 'after we load the fixtures'],
])('handles written shorthand and time clauses in other messages', (text, what, condition) => {
  expect(messagePins(text, 'en', { now })).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'request', evidence: text, what, condition }),
  ]));
});

it('keeps separate English actions and their dates in their own clauses', () => {
  const text = 'Please review the inventory by Thursday, please file the estimate by Friday.';
  expect(messagePins(text, 'en', { now })).toEqual([
    expect.objectContaining({ kind: 'request', what: 'Review the inventory', due: '2026-11-26' }),
    expect.objectContaining({ kind: 'request', what: 'File the estimate', due: '2026-11-27' }),
  ]);
});

it('leaves a leading deadline with its English action', () => {
  const pins = messagePins('By Thursday, please review the budget.', 'en', { now });
  expect(pins).toEqual([expect.objectContaining({ kind: 'request', what: 'Review the budget', due: '2026-11-26' })]);
});

it.each([
  ['By Tuesday, please submit the slides and please email the agenda.', ['2026-11-24', undefined]],
  ['Please submit the slides and please email the agenda, by Tuesday.', [undefined, '2026-11-24']],
] as const)('attaches a comma-separated date to its adjacent action', (text, [firstDue, secondDue]) => {
  const pins = messagePins(text, 'en', { now });
  expect(pins.map(({ due }) => due)).toEqual([firstDue, secondDue]);
  expect(pins).toMatchObject([
    { kind: 'request', what: 'Submit the slides' },
    { kind: 'request', what: 'Email the agenda' },
  ]);
});

it('keeps the Japanese deadline with its own text and leaves the next request undated', () => {
  const text = '第一稿の締め切りは来週火曜、資料を共有してください。';
  const pins = messagePins(text, 'ja', { now });
  expect(pins.map(({ due }) => due)).toEqual(['2026-11-24', undefined]);
  expect(pins).toMatchObject([
    { kind: 'deadline', what: '第一稿の締め切りは' },
    { kind: 'request', evidence: '資料を共有してください。' },
  ]);
});

it('explains the kinds it checked when the message contains none', () => {
  const ui = view();
  ui.setText('Nice to be here.');
  ui.button(copy.readAction)!.click();
  expect(ui.main.textContent).toContain(copy.noPins);
});

it.each([
  ['offline', copy.rewriteOffline], ['quota', copy.rewriteQuota], ['confirmation', copy.rewriteCloudUnconfirmed],
  ['disabled', copy.rewriteCloudDisabled],
] as const)('explains unavailable rewriting with router reason %s', async (block, reason) => {
  const ui = view({ cloudBlock: async () => block });
  ui.setText('Please review the draft.');
  expect(ui.button(copy.rewriteAction)?.disabled).toBe(true);
  ui.main.querySelector<HTMLInputElement>('#paste-own')!.click();
  ui.button(copy.rewriteAction)!.click();
  await vi.waitFor(() => expect(ui.main.textContent).toContain(reason));
  expect(ui.main.textContent).toContain(copy.rewriteDeviceUnsupported);
  expect(ui.button(copy.reviewCloud)).toBeUndefined();
  expect(ui.ownCloud).not.toHaveBeenCalled();
  if (block === 'confirmation') {
    ui.button(copy.settings)!.click();
    expect(ui.openSettings).toHaveBeenCalledOnce();
  } else {
    expect(ui.button(copy.settings)).toBeUndefined();
  }
});

it('still requires a fresh explicit consent for the redacted payload and reports a cloud cooldown', async () => {
  const cloudBlock = vi.fn(async () => null as null | 'quota').mockResolvedValueOnce(null).mockResolvedValue('quota');
  const ui = view({ cloudBlock });
  const text = 'Please send the fictional notes to draft@example.test.';
  ui.setText(text);
  ui.main.querySelector<HTMLInputElement>('#paste-own')!.click();
  ui.button(copy.rewriteAction)!.click();
  await vi.waitFor(() => expect(ui.button(copy.reviewCloud)).toBeDefined());
  ui.button(copy.reviewCloud)!.click();
  const dialog = ui.main.querySelector('dialog')!;
  expect(dialog.open).toBe(true);
  expect(dialog.querySelector('.payload')?.textContent).toBe('Please send the fictional notes to [EMAIL].');
  expect(ui.main.querySelector('.pasted-original')?.textContent).toBe(text);
  expect(ui.button(copy.consentSend)?.disabled).toBe(true);
  expect(ui.ownCloud).not.toHaveBeenCalled();
  dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
  ui.button(copy.consentSend)!.click();
  await vi.waitFor(() => expect(ui.main.textContent).toContain(copy.rewriteQuota));
  expect(ui.ownCloud).toHaveBeenCalledExactlyOnceWith({ text: 'Please send the fictional notes to [EMAIL].' });
});

it('fills a fictional example on request and reads it at once, without treating it as the user\'s own text', () => {
  const ui = view();
  ui.button(copy.pasteSample)!.click();
  const draft = ui.main.querySelector<HTMLTextAreaElement>('#paste-message')!;
  expect(draft.value).toMatch(/^Hi Sam, could you send me the updated vendor estimate/u);
  expect(ui.main.querySelector<HTMLInputElement>('#paste-own')!.checked).toBe(false);
  expect(ui.button(copy.rewriteAction)!.disabled).toBe(true);
  const rows = [...ui.main.querySelectorAll('.analysis-list > li')];
  expect(rows.map((row) => row.firstElementChild?.textContent)).toEqual([copy.pinRequest, copy.pinNumber, copy.pinCondition]);
  // The written correction revises the request: Wednesday holds, Thursday is struck through.
  expect(rows[0].textContent).toContain('Wednesday');
  expect(rows[0].querySelector('.pin-previous')?.textContent).toBe('Thursday');
  expect(rows[0].querySelector('.pin-changed')?.textContent).toBe(copy.pinChanged);
});

it('uses an example in the language of the text', () => {
  const ui = view({ lang: 'ja' });
  ui.button(copy.pasteSample)!.click();
  expect(ui.main.querySelector<HTMLTextAreaElement>('#paste-message')!.value).toMatch(/^佐藤さん/u);
  expect(ui.main.querySelectorAll('.analysis-list > li').length).toBeGreaterThanOrEqual(4);
});

it('keeps a written correction as its own row when no earlier point names the old day', () => {
  const pins = messagePins('The review moved. Sorry, I mean Wednesday, not Thursday.', 'en', { now });
  expect(pins.map((pin) => pin.kind)).toContain('correction');
});

it('revises the Japanese request with a written correction too', () => {
  const pins = messagePins('見積もりを木曜までに送ってもらえますか。すみません、木曜ではなく水曜でした。', 'ja', { now });
  expect(pins.map((pin) => [pin.kind, pin.dueText, pin.previous])).toEqual([['request', '水曜', '木曜']]);
});
