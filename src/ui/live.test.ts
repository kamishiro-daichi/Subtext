// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { messages } from '../i18n';
import { MeetingSession } from '../meeting';
import { liveView } from './live';

const copy = messages.en;

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('live ledger', () => {
  it('shows a transient caption on its own and freezes elapsed time when stopped', async () => {
    vi.useFakeTimers();
    const session = new MeetingSession('en', { keepTranscript: true });
    const view = liveView({ copy, lang: 'en', title: copy.liveMeeting, session, onStop() {}, onSource() {} });
    document.body.append(view.main);
    view.update();
    expect(view.main.querySelector('.said-waiting')).toBeTruthy();
    view.setCaption('please ... the draft');
    expect(view.main.querySelector('.said-line bdi')?.textContent).toBe('please ... the draft');
    view.setCaption('');
    expect(view.main.querySelector('.said-waiting')).toBeTruthy();
    expect(view.main.querySelector('.actionbar-count')?.textContent).toBe('0 pins');
    expect(session.rewind().originals).toEqual([]);

    await vi.advanceTimersByTimeAsync(1_250);
    expect(view.main.querySelector('.session-time')?.textContent).toBe('00:01');
    session.ingest('Could you send the memo by Friday?');
    view.update();
    view.setState('stopped');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(view.main.querySelector('.said-line bdi')?.textContent).toBe('Could you send the memo by Friday?');
    expect(view.main.querySelector('.session-state')?.textContent).toBe(copy.liveStopped);
    expect(view.main.querySelector('.session-time')?.textContent).toBe('00:01');
    expect(session.stop().transcript?.map((line) => line.text)).toEqual(['Could you send the memo by Friday?']);
    view.dispose();
  });

  it('keeps the visible anchor when a new pin arrives and returns to the latest pin on request', () => {
    const session = new MeetingSession('en');
    const view = liveView({ copy, lang: 'en', title: copy.demoMeeting, session, demo: true, onStop() {}, onSource() {} });
    document.body.append(view.main);
    session.ingest('Please send the visitor list.');
    view.update();

    const scroller = view.main.querySelector<HTMLElement>('.live-scroller')!;
    const oldPin = view.main.querySelector<HTMLElement>('.row')!;
    const newPins = view.main.querySelector<HTMLButtonElement>('.new-pins')!;
    vi.spyOn(oldPin, 'getBoundingClientRect').mockImplementation(() => {
      const index = [...(oldPin.parentElement?.children ?? [])].indexOf(oldPin);
      return new DOMRect(0, index * 100 - scroller.scrollTop, 500, 100);
    });
    view.main.querySelector<HTMLButtonElement>('.everything-said')!.click();
    scroller.scrollTop = 40;
    view.setCaption('The review budget is 50 dollars.');
    session.ingest('The review budget is 50 dollars.');
    view.update();

    expect(view.main.querySelector('.said-line:last-child bdi')?.textContent).toBe('The review budget is 50\u00a0dollars.');
    expect(view.main.querySelector('.row')?.classList.contains('pin-number')).toBe(true);
    expect(scroller.scrollTop).toBe(140);
    expect(oldPin.getBoundingClientRect().top).toBe(-40);
    expect(newPins.hidden).toBe(false);
    expect(newPins.textContent).toBe('1 new pin');
    newPins.click();
    expect(scroller.scrollTop).toBe(0);
    expect(newPins.hidden).toBe(true);
    expect(document.activeElement).toBe(view.main.querySelector('.row'));
    view.dispose();
  });
});

it('keeps only two unanswered questions in the band and returns acknowledged rows to the ledger', () => {
  const session = new MeetingSession('en', { ownName: 'Mika' });
  const view = liveView({ copy, lang: 'en', title: copy.liveMeeting, session, onStop() {}, onSource() {} });
  document.body.append(view.main);
  ['the plan', 'the budget', 'the room'].forEach((topic) => {
    session.ingest(`Mika, what do you think about ${topic}?`);
    view.update();
  });
  expect(view.main.querySelectorAll('.pending-questions .row-you')).toHaveLength(2);
  expect(view.main.querySelector('.more-questions')?.textContent).toBe('More questions for you: 1');
  expect(view.main.querySelector('[aria-live="polite"]')?.textContent).toContain('the room');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'W', bubbles: true }));
  expect(view.main.querySelector('.row-questions')?.hasAttribute('hidden')).toBe(false);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  view.main.querySelector<HTMLButtonElement>('.question-ack')!.click();
  expect(view.main.querySelectorAll('.pending-questions .row-you')).toHaveLength(2);
  expect(view.main.querySelector('.pin-rows .row-you')).toBeNull();
  expect(view.main.querySelector('.pin-rows .pin-question_to_me')?.textContent).toContain('the plan');
  view.dispose();
});

it('keeps one line in the explanation and the full corrections and conditions in Everything said', () => {
  let now = new Date(2026, 10, 21, 12).getTime();
  const session = new MeetingSession('en', { now: () => now });
  const view = liveView({ copy, lang: 'en', title: copy.liveMeeting, session, onStop() {}, onSource() {} });
  document.body.append(view.main);
  const originals = [
    'Could you send the minutes by next Friday?',
    'Actually, make that next Thursday.',
    'We will sign the contract only if Legal approves.',
    'The projector is ready.',
  ];
  for (const text of originals) {
    session.ingest(text);
    now += 1_000;
  }
  view.update();
  view.main.querySelector<HTMLButtonElement>('.rewind-button')!.click();

  expect(view.main.querySelectorAll('.said-line')).toHaveLength(2);
  expect(view.main.querySelector('.explanation-quote')?.textContent).toBe(originals.at(-1));
  expect(view.main.querySelector('.live-all')?.hasAttribute('hidden')).toBe(true);
  view.main.querySelector<HTMLButtonElement>('.everything-said')!.click();
  expect(view.main.querySelector('.live-all')?.hasAttribute('hidden')).toBe(false);
  expect(view.main.querySelector('.live-all .catch')?.textContent).toContain('only if Legal approves');
  expect(view.main.querySelector('.live-all del')?.textContent).toBe('next Friday');
  view.dispose();
});

it('opens the rewind with W and restores button focus on Escape', () => {
  const session = new MeetingSession('en');
  const view = liveView({ copy, lang: 'en', title: copy.liveMeeting, session, onStop() {}, onSource() {} });
  document.body.append(view.main);
  session.ingest('Please send the review.');
  view.update();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'W', bubbles: true }));
  expect(view.main.querySelector('.rewind-panel')?.hasAttribute('hidden')).toBe(false);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(view.main.querySelector('.rewind-panel')?.hasAttribute('hidden')).toBe(true);
  expect(document.activeElement).toBe(view.main.querySelector('.rewind-button'));
  view.dispose();
});

it('uses the kind and time as the disclosure for one original panel per row', () => {
  const session = new MeetingSession('en', { now: () => new Date(2026, 10, 21, 12, 31).getTime() });
  const remove = vi.fn();
  const view = liveView({ copy, lang: 'en', title: copy.liveMeeting, session, onStop() {}, onSource() {}, onRemove: remove });
  document.body.append(view.main);
  try {
    const spoken = 'Please share the agenda.';
    session.ingest(spoken);
    view.update();
    const row = view.main.querySelector('.pin-rows .row')!;
    const details = row.querySelector<HTMLDetailsElement>('.row-disclosure')!;
    const summary = details.querySelector('summary')!;
    const panel = row.querySelector<HTMLElement>('.row-original-panel')!;
    expect(row.querySelectorAll('summary')).toHaveLength(1);
    expect(summary.getAttribute('aria-label')).toBe('Request, 12:31, show what was said');
    expect(summary.getAttribute('aria-controls')).toBe(panel.id);
    expect(panel.hidden).toBe(true);
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector('p')?.textContent).toBe(spoken);
    panel.querySelector('button')?.click();
    expect(remove).toHaveBeenCalledOnce();
  } finally {
    view.dispose();
  }
});

it('puts flagged lines before other speech, retaining pins, reasons and word explanations', () => {
  const session = new MeetingSession('en');
  session.ingest('The budget is 37 dollars.');
  session.ingest('Please send the estimate.');
  const advice = (text: string) => text.includes('37') ? {reasons: ['number'], glosses: []}
    : {reasons: [], glosses: [{term: 'Estimate', plain: 'a prediction of cost'}]};
  const view = liveView({ copy, lang: 'en', title: copy.demoMeeting, session, onStop() {}, onSource() {},
    rowAdvice: (pin) => advice(pin.evidence), rewindAdvice: (line) => advice(line.text) });
  document.body.append(view.main);
  view.update();
  expect(view.main.querySelectorAll('.ledger .pin-rows > li')).toHaveLength(2);
  expect(view.main.querySelector('.ledger .row-reason')?.textContent).toBe('Watch: number');
  expect(view.main.querySelector('.ledger .row-gloss')?.textContent).toMatch(/Estimate.*prediction/u);
  view.main.querySelector<HTMLButtonElement>('.rewind-button')!.click();
  expect(view.main.querySelector('.explanation-quote')?.textContent).toContain('37');
  expect(view.main.querySelector('.explanation')?.textContent).not.toContain('estimate');
  view.dispose();
});

it('learns the selected figure from both a row disclosure and rewind', () => {
  const session = new MeetingSession('en');
  const onLost = vi.fn();
  const onRepair = vi.fn();
  const parts = vi.fn(() => ({
    slots: [{ id: 'number:0', kind: 'number' as const, dimension: 'figures' as const,
      load: 1, text: '31', value: 31 }],
    onLost,
  }));
  const view = liveView({ copy, lang: 'en', title: copy.liveMeeting, session, onStop() {}, onSource() {}, parts, onRepair });
  document.body.append(view.main);
  try {
    session.ingest('The cabin holds 31 visitors.');
    view.update();
    const disclosure = view.main.querySelector<HTMLDetailsElement>('.row-disclosure')!;
    disclosure.open = true;
    disclosure.dispatchEvent(new Event('toggle'));
    const figureButton = (section: Element) => [...section.querySelectorAll('button')]
      .find((control) => control.getAttribute('aria-label') === 'I lost this: the figure, 31');
    const panel = view.main.querySelector('.row-original-panel')!;
    expect(disclosure.querySelector('summary')?.getAttribute('aria-controls')).toBe(panel.id);
    figureButton(panel)?.click();
    expect(onLost).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ dimension: 'figures', load: 1 }));
    expect(panel.querySelector('.which-part-help')?.textContent).toBe('the figure: 31');
    expect(panel.querySelector('.repair-phrase')?.textContent).toBe('You mean 31?');
    panel.querySelector<HTMLButtonElement>('.repair-controls .button')?.click();
    expect(onRepair).toHaveBeenCalledExactlyOnceWith({ rowId: session.pins[0].id }, expect.objectContaining({ id: 'number:0' }), true);

    view.main.querySelector<HTMLButtonElement>('.rewind-button')!.click();
    view.main.querySelectorAll<HTMLButtonElement>('.explanation-actions button')[1].click();
    expect(onLost).toHaveBeenCalledTimes(2);
    expect(parts.mock.calls.length).toBeGreaterThanOrEqual(2);
  } finally {
    view.dispose();
  }
});

it('keeps at most two recognized lines, and only uses names supplied with the recorded script', () => {
  const session = new MeetingSession('en');
  const view = liveView({ copy: messages.ja, lang: 'ja', conversationLanguage: 'en', title: copy.liveMeeting, session,
    speakerName: (line) => line.text === 'One more.' ? 'Leo' : undefined, onStop() {}, onSource() {} });
  document.body.append(view.main);
  for (const text of ['The first turn.', 'Priya, are you coming?', 'One more.']) session.ingest(text);
  view.update();
  expect([...view.main.querySelectorAll('.said-speaker')].map((item) => item.textContent)).toEqual(['誰か', 'Leo']);
  expect(view.main.querySelector('.live-said')?.textContent).not.toContain('The first turn.');
  expect(view.main.querySelector<HTMLButtonElement>('.everything-said')?.getAttribute('aria-expanded')).toBe('false');
  view.dispose();
});

it('uses one explicit observation for each response to the explanation', () => {
  const now = Date.now();
  const session = new MeetingSession('en', { now: () => now });
  const part = { id: 'phrase:0', kind: 'phrase' as const, dimension: 'words' as const, text: "It's getting late", load: 1 };
  const onLost = vi.fn();
  const onRepair = vi.fn();
  const view = liveView({ copy, lang: 'en', title: copy.liveMeeting, session, onStop() {}, onSource() {},
    parts() { return { slots: [part], onLost, onRepair }; } });
  document.body.append(view.main);
  session.ingest("It's getting late.");
  view.update();
  view.main.querySelector<HTMLButtonElement>('.rewind-button')!.click();
  expect(view.main.querySelector('.explanation-quote mark')?.textContent).toBe(part.text);
  const [gotIt, lost] = view.main.querySelectorAll<HTMLButtonElement>('.explanation-actions button');
  lost.click();
  lost.click();
  expect(onLost).toHaveBeenCalledExactlyOnceWith(part);
  gotIt.click();
  expect(onRepair).toHaveBeenCalledExactlyOnceWith(part, true);
  expect(view.main.querySelector<HTMLElement>('.rewind-panel')?.hidden).toBe(true);
  view.dispose();
});
