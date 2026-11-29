import { describe, expect, it } from 'vitest';
import { topicIndex } from './topics';

describe('topics', () => {
  it('starts a new topic after a long pause or a moving-on cue', () => {
    const pins = [
      { at: 0, evidence: 'Send the report by Friday.' },
      { at: 5_000, evidence: 'Budget is 40 dollars.' },
      { at: 9_000, evidence: 'Next, the offsite is on Monday.' },
      { at: 60_000, evidence: 'Priya will book the room.' },
    ];
    expect(topicIndex(pins, 'en')).toEqual([0, 0, 1, 2]);
  });

  it('reads Japanese cues', () => {
    expect(topicIndex([{ at: 0, evidence: '金曜までに資料を送ってください' }, { at: 3_000, evidence: '次に、来週の会議です' }], 'ja')).toEqual([0, 1]);
  });
});
