import { expect, it } from 'vitest';
import { RecentWords } from '../interpret/recent';

it('segments Japanese and drops its small words', () => {
  const heard = new RecentWords('ja');
  heard.final('来週の締め切りです', 1000);
  const words = heard.candidates(2000);
  expect(words).toContain('締め切り');
  expect(words).not.toContain('です');
});
