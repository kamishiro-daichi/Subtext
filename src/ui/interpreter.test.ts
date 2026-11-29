// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { interpreterView, type InterpreterOptions } from './interpreter';

let hear: (text: string) => void = () => {};
let partial: (text: string) => void = () => {};
let clip: (clip: { mimeType: 'audio/wav'; data: string }) => void = () => {};
const base = (interpret: InterpreterOptions['interpret'], blocked: InterpreterOptions['blocked'] = () => null): InterpreterOptions => ({
  lang: 'en', from: 'en', to: 'ja', interpret, blocked, onSource: vi.fn(), onEnd: vi.fn(), onRestart: vi.fn(),
  listen: async (callbacks) => { hear = callbacks.onFinal; partial = callbacks.onInterim; clip = callbacks.onClip; return { stop: vi.fn() }; },
});

beforeEach(() => {
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.open = true; };
});
afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); });

it('translates lines said within one pause together and offers replies with their meaning', async () => {
  const interpret = vi.fn<InterpreterOptions['interpret']>(async () => ({
    translation: '金曜は空いていますか？', source: 'on_device' as const,
    replies: [{ kind: 'answer' as const, say: 'Yes, I am free.', means: 'はい、空いています。' }],
  }));
  const options = base(interpret);
  const { main } = interpreterView(options);
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  hear('Hi.');
  hear('Are you free on Friday?');
  expect(interpret).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(interpret).toHaveBeenCalledTimes(1);
  expect(interpret.mock.calls[0]?.[0]).toBe('Hi. Are you free on Friday?');
  expect(main.querySelector('.turn-said')?.textContent).toBe('Hi. Are you free on Friday?');
  expect(main.querySelector('.turn-meaning')?.textContent).toBe('金曜は空いていますか？');
  expect(options.onSource).toHaveBeenCalledWith('on_device');
  const replies = [...main.querySelectorAll('.interpreter-reply')];
  expect(replies[0]?.querySelector('.reply-say')?.textContent).toBe('Yes, I am free.');
  expect(replies[0]?.querySelector('.reply-means')?.getAttribute('lang')).toBe('ja');
  // Asking to repeat stays on offer after the model's replies.
  expect(replies.at(-1)?.querySelector('.reply-kind')?.textContent).toBe('Ask');
});

it('keeps the line and the fixed replies when no translation comes back, and says why', async () => {
  const { main } = interpreterView(base(async () => null, () => 'off'));
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  hear('Could you send it by Friday?');
  await vi.advanceTimersByTimeAsync(1000);
  expect(main.querySelector('.turn-said')?.textContent).toBe('Could you send it by Friday?');
  expect(main.querySelector('.turn-meaning')?.textContent).toBe('No translation for this line.');
  expect(main.querySelector('.interpreter-note')?.textContent).toContain('AI is off');
  // The rules read it as a request at once: yes, no, and a readback of the day, then the two fixed asks.
  const cards = [...main.querySelectorAll('.interpreter-reply .reply-say')].map((card) => card.textContent);
  expect(cards).toEqual(['Sure, I can do that.', 'Sorry, I\u2019m not able to do that.', 'Just to check: Friday, right?',
    'Sorry, could you say that again?', 'Could you speak more slowly, please?']);
});

it('shows a chosen reply large and sends nothing after the conversation ends', async () => {
  const interpret = vi.fn<InterpreterOptions['interpret']>(async () => null);
  const options = base(interpret);
  const { main, stop } = interpreterView(options);
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  main.querySelector<HTMLButtonElement>('.interpreter-reply')!.click();
  expect(main.querySelector('.interpreter-show .show-say')?.textContent).toBe('Sorry, could you say that again?');
  hear('One more thing.');
  stop();
  await vi.advanceTimersByTimeAsync(2000);
  expect(interpret).not.toHaveBeenCalled();
});

it('says why listening stopped and offers to start again', async () => {
  const options = base(async () => null);
  options.listen = async (callbacks) => { callbacks.onError('unexpected', 'network'); return null; };
  const { main } = interpreterView(options);
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  expect(main.querySelector('.interpreter-code')?.textContent).toBe('Reason: network');
  expect(main.querySelectorAll('.interpreter-again')).toHaveLength(1);
  main.querySelector<HTMLButtonElement>('.interpreter-again')!.click();
  expect(options.onRestart).toHaveBeenCalled();
});

it('fills a recorded turn with what was said and its translation, and drops silence', async () => {
  const options = base(async () => null);
  const answers = [
    { said: 'Are you free on Friday?', translation: '金曜は空いていますか？', replies: [], source: 'in_cloud' as const },
    { said: '', translation: '', replies: [], source: 'in_cloud' as const },
  ];
  options.interpretClip = vi.fn(async () => answers.shift() ?? null);
  const { main } = interpreterView(options);
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  clip({ mimeType: 'audio/wav', data: 'AAAA' });
  expect(main.querySelector('.turn-said')?.textContent).toBe('Heard. Writing it down…');
  clip({ mimeType: 'audio/wav', data: 'AAAA' });
  await vi.advanceTimersByTimeAsync(10);
  const turns = [...main.querySelectorAll('.interpreter-turn')];
  expect(turns).toHaveLength(1);
  expect(turns[0]?.querySelector('.turn-said')?.textContent).toBe('Are you free on Friday?');
  expect(turns[0]?.querySelector('.turn-meaning')?.textContent).toBe('金曜は空いていますか？');
  expect(options.onSource).toHaveBeenCalledWith('in_cloud');
});

it('shows the fast translation before the replies arrive and keeps it', async () => {
  let reply: (value: Awaited<ReturnType<InterpreterOptions['interpret']>>) => void = () => {};
  const options = base(() => new Promise((resolve) => { reply = resolve; }));
  options.translate = async () => '金曜までに送れますか？';
  const { main } = interpreterView(options);
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  hear('Could you send it by Friday?');
  await vi.advanceTimersByTimeAsync(1000);
  expect(main.querySelector('.turn-meaning')?.textContent).toBe('金曜までに送れますか？');
  // The rule replies are on screen before the model has said anything.
  expect(main.querySelector('.reply-say')?.textContent).toBe('Sure, I can do that.');
  reply({ translation: '別の訳', source: 'on_device', replies: [{ kind: 'accept', say: 'Sure, I will.', means: 'はい、送ります。' }] });
  await vi.advanceTimersByTimeAsync(10);
  expect(main.querySelector('.turn-meaning')?.textContent).toBe('金曜までに送れますか？');
  // The model's "accept" takes the place of the rule's "accept"; nothing else moves.
  expect([...main.querySelectorAll('.reply-say')].slice(0, 3).map((card) => card.textContent))
    .toEqual(['Sure, I will.', 'Sorry, I\u2019m not able to do that.', 'Just to check: Friday, right?']);
});

it('shows replies as soon as a line is heard, before the pause ends and with no model', async () => {
  const interpret = vi.fn<InterpreterOptions['interpret']>(async () => null);
  const { main } = interpreterView(base(interpret));
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  hear('Do you want to get lunch tomorrow');
  expect(interpret).not.toHaveBeenCalled();
  expect([...main.querySelectorAll('.reply-say')].slice(0, 3).map((card) => card.textContent))
    .toEqual(['Sure, that sounds good.', 'Thank you, but I can\u2019t this time.', 'Can I tell you later?']);
  expect(main.querySelector('.interpreter-for')?.textContent).toBe('For \u201cDo you want to get lunch tomorrow\u201d');
  expect(main.querySelector('.interpreter-for')?.hasAttribute('hidden')).toBe(false);
});

it('explains an expression in what was said, in the language the user reads', async () => {
  const { main } = interpreterView(base(async () => null));
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  hear('Maybe another time.');
  const hint = main.querySelector<HTMLElement>('.turn-hint');
  expect(hint?.hidden).toBe(false);
  expect(hint?.textContent).toBe('\u201cMaybe another time\u201d often means: 今回は遠慮したい');
  expect(hint?.getAttribute('lang')).toBe('ja');
  expect(main.querySelector('.reply-say')?.textContent).toBe('Would another day work better?');
});

it('gives the model the lines before this one, and drops a reply that invents a time', async () => {
  const interpret = vi.fn<InterpreterOptions['interpret']>(async () => ({
    translation: '金曜は？', source: 'on_device' as const,
    replies: [{ kind: 'answer' as const, say: 'I am free at 5.', means: '5時なら空いています。' }, { kind: 'ask' as const, say: 'Which Friday?', means: 'どの金曜ですか？' }],
  }));
  const { main } = interpreterView(base(interpret));
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  hear('We have a meeting next week.');
  await vi.advanceTimersByTimeAsync(1000);
  hear('How about Friday?');
  await vi.advanceTimersByTimeAsync(1000);
  expect(interpret.mock.calls[1]?.[2]).toEqual(['We have a meeting next week.']);
  const cards = [...main.querySelectorAll('.reply-say')].map((card) => card.textContent);
  expect(cards).not.toContain('I am free at 5.');
  expect(cards).toContain('Which Friday?');
});

it('puts what the user writes into the other language and shows it large, only when asked', async () => {
  const compose = vi.fn(async (text: string) => text === '空いています' ? 'I am free.' : null);
  const options = { ...base(async () => null), compose };
  const { main } = interpreterView(options);
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  const input = main.querySelector<HTMLTextAreaElement>('.interpreter-compose textarea')!;
  expect(input.getAttribute('lang')).toBe('ja');
  const show = main.querySelector<HTMLButtonElement>('.interpreter-compose .button')!;
  expect(show.textContent).toBe('Show it in English');
  show.click();
  expect(compose).not.toHaveBeenCalled();
  input.value = '空いています';
  show.click();
  await vi.advanceTimersByTimeAsync(10);
  expect(compose).toHaveBeenCalledWith('空いています');
  expect(main.querySelector('.interpreter-show .show-say')?.textContent).toBe('I am free.');
  expect(main.querySelector('.interpreter-show .show-means')?.textContent).toBe('空いています');
  main.querySelector<HTMLButtonElement>('.show-close')!.click();
  input.value = '無理です';
  show.click();
  await vi.advanceTimersByTimeAsync(10);
  expect(main.querySelector('.interpreter-compose .interpreter-note')?.textContent).toContain('could not be translated');
  expect(main.querySelector('.interpreter-show')).toBeNull();
});

it('has no box for the user\u2019s own words unless the caller can translate them', async () => {
  const { main } = interpreterView({ ...base(async () => null), to: 'es', compose: async () => 'x' });
  expect(main.querySelector('.interpreter-compose')).toBeNull();
});

it('reads words that are still being said, dimmed, and the final words replace them', async () => {
  const { main } = interpreterView({ ...base(async () => null), watch: true });
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  partial("you can't submit it after friday");
  const shown = () => [...main.querySelectorAll('.interpreter-reply')].map((card) => [card.classList.contains('is-provisional'), card.querySelector('.reply-say')?.textContent]);
  expect(shown()).toEqual([[true, "can't submit"], [true, 'Friday']]);
  hear("you can't submit it after friday at 3 pm");
  expect(shown()).toEqual([[false, "can't submit"], [false, 'Friday at 3 pm']]);
});

const keptCards = (main: HTMLElement) => [...main.querySelectorAll('.interpreter-reply-list > *')]
  .map((node) => (node.classList.contains('interpreter-reply') ? node.querySelector('.reply-say')?.textContent : ''));

it('keeps each item in the place where it was first shown while later things are said', async () => {
  const { main } = interpreterView({ ...base(async () => null), watch: true });
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  hear('the assignment is due on friday at 3 pm');
  await vi.advanceTimersByTimeAsync(1000);
  const first = keptCards(main);
  expect(first[0]).toBe('Friday at 3 pm');
  hear("you can't submit it late");
  await vi.advanceTimersByTimeAsync(1000);
  const second = keptCards(main);
  // The earlier item has not moved; the new one took the next free place.
  expect(second[0]).toBe('Friday at 3 pm');
  expect(second[1]).toBe("can't submit");
  hear('the report is due at 5 pm');
  await vi.advanceTimersByTimeAsync(1000);
  expect(keptCards(main).slice(0, 2)).toEqual(['Friday at 3 pm', "can't submit"]);
});

it('shows as many places as the listener chose and no more', async () => {
  const { main } = interpreterView({ ...base(async () => null), watch: true, display: { count: 3, position: 'below' } });
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  for (const line of ['meet at 3 pm', 'pay 25 dollars', 'call on monday at noon', 'bring 2 copies', 'finish by friday at 6 pm']) {
    hear(line);
    await vi.advanceTimersByTimeAsync(1000);
  }
  expect(main.querySelectorAll('.interpreter-reply-list > *:is(.interpreter-reply, .interpreter-slot-empty)').length).toBe(3);
  expect(main.querySelectorAll('.interpreter-reply').length).toBe(3);
});

it('remembers the display choice through the host and moves the list above the lines', async () => {
  const onDisplay = vi.fn();
  const { main } = interpreterView({ ...base(async () => null), watch: true, onDisplay });
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  expect(main.dataset.keepPosition).toBe('below');
  const [count, position] = [...main.querySelectorAll<HTMLSelectElement>('.interpreter-display select')];
  count!.value = '3';
  count!.dispatchEvent(new Event('change'));
  expect(onDisplay).toHaveBeenLastCalledWith({ count: 3, position: 'below' });
  position!.value = 'above';
  position!.dispatchEvent(new Event('change'));
  expect(onDisplay).toHaveBeenLastCalledWith({ count: 3, position: 'above' });
  expect(main.dataset.keepPosition).toBe('above');
});

it('"What was that word?" offers the words from the last few seconds, newest first, and answers for the one picked', async () => {
  let clock = 1000;
  const { main } = interpreterView({ ...base(async () => null), watch: true, now: () => clock });
  document.body.append(main);
  await vi.advanceTimersByTimeAsync(0);
  partial('the quarterly');
  clock = 2000;
  partial('the quarterly forecast and the API');
  clock = 3500;
  main.querySelector<HTMLButtonElement>('.interpreter-word')!.click();
  const words = () => [...main.querySelectorAll('dialog.interpreter-words .interpreter-reply .reply-say')].map((node) => node.textContent);
  expect(words()).toEqual(['API', 'forecast', 'quarterly']);
  // A word that is not in the notebook comes with the question to ask the speaker.
  [...main.querySelectorAll<HTMLButtonElement>('dialog.interpreter-words .interpreter-reply')].find((card) => card.textContent?.startsWith('forecast'))!.click();
  expect(main.querySelector('dialog.interpreter-words')?.textContent).toContain('What does “forecast” mean?');
  // A word that is in the notebook comes with its usual meaning.
  main.querySelector<HTMLButtonElement>('.interpreter-words-back')!.click();
  [...main.querySelectorAll<HTMLButtonElement>('dialog.interpreter-words .interpreter-reply')].find((card) => card.textContent?.startsWith('API'))!.click();
  expect(main.querySelector('dialog.interpreter-words')?.textContent).toContain('Usually means');
});

it('says so when no word has been heard in the last few seconds, and keeps nothing afterwards', async () => {
  let clock = 0;
  const view = interpreterView({ ...base(async () => null), now: () => clock });
  document.body.append(view.main);
  await vi.advanceTimersByTimeAsync(0);
  hear('something unusual');
  clock = 60000;
  view.main.querySelector<HTMLButtonElement>('.interpreter-word')!.click();
  expect(view.main.querySelector('dialog.interpreter-words')?.textContent).toContain('No recent words yet');
  view.stop();
});
