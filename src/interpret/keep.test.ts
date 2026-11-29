import { describe, expect, it } from 'vitest';
import { keepItems } from './keep';
import { understand } from './understand';

const keep = (text: string) => { const { act, focus } = understand(text, 'en', 'en'); return keepItems(text, 'en', act, focus); };

describe('what a video leaves on the keep list', () => {
  it('keeps a time exactly as said, with the words around it', () => {
    expect(keep('the assignment is due on Friday at 3 pm so start early')).toEqual([
      { kind: 'figure', keep: 'Friday at 3 pm', said: 'the assignment is due on Friday at 3 pm so start early' },
    ]);
  });

  it('keeps the corrected value and names the one it replaced', () => {
    expect(keep('the quiz is at 3 pm. Actually, make it 3:30 pm.')[0]?.keep).toBe('3:30 pm (not 3 pm)');
  });

  it('keeps an amount with its unit', () => {
    expect(keep('the final exam counts for 40 percent of your grade')[0]?.keep).toBe('40 percent');
  });

  it('keeps a line that tells the listener to do something', () => {
    expect(keep('please read chapter two before the next class')).toEqual([
      { kind: 'task', keep: 'please read chapter two before the next class', said: '' },
    ]);
  });

  it('keeps the small word that turns a sentence around: not, unless, only, moved', () => {
    expect(keep("you can't submit it after friday at 3 pm").map(({ kind, keep: kept }) => [kind, kept])).toEqual([
      ['not', "can't submit"], ['figure', 'Friday at 3 pm'],
    ]);
    expect(keep('bring your id unless you already registered')[0]).toMatchObject({ kind: 'condition', keep: 'unless you already registered' });
    expect(keep('only the first two chapters will be on the test')[0]).toMatchObject({ kind: 'limit', keep: 'only the first two chapters' });
    expect(keep('the meeting moved from room 204 to room 310')[0]).toMatchObject({ kind: 'change', keep: 'moved from room 204 to room 310' });
    expect(keep('do not use chatgpt for this assignment')[0]).toMatchObject({ kind: 'not', keep: 'do not use' });
  });

  it('keeps nothing from talk with nothing to hold on to', () => {
    expect(keep('so that is an interesting idea in general')).toEqual([]);
  });

  it('shortens long context around the figure', () => {
    const [item] = keep(`${'this part of the lecture goes on for quite a while and '.repeat(3)}the deadline is March 14 for everyone in this section of the course`);
    expect(item?.keep).toBe('March 14');
    expect(item?.said.length).toBeLessThanOrEqual(112);
    expect(item?.said).toContain('March 14');
  });
});

describe('how fast it reads', () => {
  it('reads a long line in a few milliseconds, so every partial result can be read as it arrives', () => {
    const line = 'you cannot submit it after friday at 3 pm unless you already registered and only the first two chapters will be on the test which moved from room 204 to room 310';
    keep(line);
    const started = performance.now();
    for (let run = 0; run < 100; run++) keep(line);
    // About 1 ms here; a person reacts to what they see in about 200 ms, so the reading is not the wait.
    expect((performance.now() - started) / 100).toBeLessThan(10);
  });

  it('keeps the place with the time: a room or a gate loses nobody the time', () => {
    expect(keep('the meeting is at 3:30 in room 204').map(({ keep: kept }) => kept)).toEqual(['room 204', '3:30']);
    expect(keep('the flight leaves from gate B12 at 6:45 am').map(({ keep: kept }) => kept)).toContain('gate B12');
  });

  it('keeps the wrong answer the speaker ruled out, and that something is closed', () => {
    expect(keep("it's due on the 14th, not the 15th").map(({ keep: kept }) => kept)).toContain('not the 15th');
    expect(keep('the lab is closed on Monday').map(({ keep: kept }) => kept)).toContain('is closed on Monday');
  });

  it('leaves small talk and an ordinary "full" alone', () => {
    expect(keep('that is a really interesting question')).toEqual([]);
    expect(keep('she gave a full explanation of the idea')).toEqual([]);
  });

  it('stops a cue at the end of its clause and does not repeat a figure it already holds', () => {
    const kept = keep('the lab is closed on monday and the test is in room 204').map(({ keep: text }) => text);
    expect(kept).toEqual(['is closed on monday', 'room 204']);
  });

  it('keeps a change up to the comma, with the place it moved to and the one it was not', () => {
    const kept = keep('the midterm has been moved to room 204, not the main hall').map(({ keep: text }) => text);
    expect(kept).toEqual(['has been moved to room 204', 'not the main hall']);
  });
});
