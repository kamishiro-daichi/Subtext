// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { ConversationMoments, momentAxes } from '../model/memory';
import { createTwin, migrateTwin, updateTwin } from '../twin';
import { growthPage, notePrompt } from './growth';

it('stores a success without its source identifier and shows only the slot description', () => {
  const tracker = new ConversationMoments(1000, true);
  const evidence = {alone:0.25, assisted:0.25, helped:false, loads:momentAxes([{dimension:'changes', load:1}])};
  tracker.predict(['ephemeral-row-id'], evidence, [1,1,1]);
  tracker.success('correctedFigure', tracker.predicted('ephemeral-row-id')!);
  const memory = {
    ...tracker.finish('session-id', 70_000),
    temporaryOriginal: 'Original practice line',
  };
  let state = updateTwin(createTwin(), {type:'memory', memory});
  expect(JSON.stringify(state.memories)).not.toContain('ephemeral-row-id');
  expect(JSON.stringify(state.memories)).not.toContain(memory.temporaryOriginal);
  state = updateTwin(state, {type:'memory-edit', id:memory.id, title:'My meeting', note:'I asked about the change.'});
  const page = growthPage({lang:'en', memories:state.memories, edit:vi.fn(), remove:vi.fn()});
  expect(page.querySelector('h3')?.textContent).toBe('My meeting');
  expect(page.querySelector('.memory-practice-label')?.textContent).toBe('Practice');
  expect(page.querySelector('li')?.textContent).toBe('Caught a corrected figure');
  expect(page.querySelector('.memory-note')?.textContent).toBe('I asked about the change.');
  expect(page.textContent).not.toMatch(/bits|0\.25|score/i);
  expect(updateTwin(state, {type:'memory-remove', id:memory.id}).memories).toEqual([]);
});

it('accepts an optional one-line note and lets a listener skip it', async () => {
  const save = vi.fn(async (_note: string) => {});
  const prompt = notePrompt('en', save);
  const host = document.createElement('main');
  const heading = document.createElement('h1');
  host.append(heading, prompt);
  document.body.append(host);
  prompt.querySelector('input')!.value = 'I asked once.';
  const done = prompt.querySelector('button')!;
  done.focus();
  done.click();
  await vi.waitFor(() => expect(prompt.parentElement).toBeNull());
  expect(save).toHaveBeenCalledExactlyOnceWith('I asked once.');
  expect(document.activeElement).toBe(heading);
  const skipped = notePrompt('ja', save);
  host.append(skipped);
  const skip = skipped.querySelectorAll('button')[1];
  skip.focus();
  skip.click();
  expect(skipped.parentElement).toBeNull();
  expect(document.activeElement).toBe(heading);
  expect(save).toHaveBeenCalledOnce();
  host.remove();
});

it('gives existing listeners an empty memory collection without changing their posterior', () => {
  const { memories, ...oldProfile } = createTwin();
  const migrated = migrateTwin(oldProfile);
  expect(migrated.listener).toBe(oldProfile.listener);
  expect(migrated.memories).toEqual(memories);
});

it('merges identical visible descriptions within a single conversation in each language', () => {
  const tracker = new ConversationMoments(1000, false);
  const evidence = {alone:0.25, assisted:0.25, helped:false, loads:momentAxes([])};
  for (const helped of [true, false, false]) tracker.success('addressed', {...evidence, helped});
  const first = tracker.finish('a', 10_000);
  const second = {...first, id:'b', moments: first.moments.slice(0, 1)};
  for (const [lang, expected] of [
    ['en', ['Answered 3 questions asked of you', 'Answered a question asked of you']],
    ['ja', ['自分への質問に3回答えた', '自分への質問に答えた']],
  ] as const) {
    const page = growthPage({ lang, memories:[first, second], edit:vi.fn(), remove:vi.fn() });
    expect([...page.querySelectorAll('.memory li')].map(row => row.textContent)).toEqual(expected);
  }
});

it('names allowlisted fictional checkpoints only in practice and never writes their source identifiers', () => {
  const evidence = {alone:0.25, assisted:0.25, helped:false, loads:momentAxes([])};
  for (const practice of [true, false]) {
    const tracker = new ConversationMoments(1000, practice);
    tracker.success('correctedDate', evidence, false, 'e3a-2');
    const memory = tracker.finish('a', 10_000);
    const twin = updateTwin(createTwin(), {type: 'memory', memory});
    const page = growthPage({lang:'en', memories:twin.memories, edit:vi.fn(), remove:vi.fn()});
    expect(page.querySelector('li')?.textContent).toBe(practice ? 'Caught the corrected cake-shop time' : 'Caught a corrected date or time');
    expect(JSON.stringify(twin.memories)).not.toContain('e3a-2');
    if (!practice) expect(JSON.stringify(twin.memories)).not.toContain('practiceDetail');
  }
});
