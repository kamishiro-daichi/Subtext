import { describe, expect, it } from 'vitest';
import { roleCopy } from '../i18n/role';
import { lineRole } from './role';

describe('line roles', () => {
  it.each([
    ["How's it going?", 'greeting'], ['Hey, how are you doing?', 'greeting'], ['How was your weekend?', 'greeting'],
    ['Got a minute?', 'opener'], ['Hey, quick question about the deck.', 'opener'], ['Can I run something by you?', 'opener'],
    ['Send the report by Friday.', undefined], ['How are you planning to fix it?', undefined],
  ] as const)('reads %s as %s', (text, role) => {
    expect(lineRole(text, 'en')).toBe(role);
  });

  it.each([
    ['お疲れさまです', 'greeting'], ['最近どう？', 'greeting'], ['ちょっといいですか', 'opener'],
    ['今お時間ありますか', 'opener'], ['金曜までに資料をお願いします', undefined],
  ] as const)('reads %s as %s in Japanese', (text, role) => {
    expect(lineRole(text, 'ja')).toBe(role);
  });

  it('keeps every reason to ten words or fewer in English', () => {
    for (const text of [roleCopy.en.greetingWhy, roleCopy.en.openerWhy]) expect(text.split(/\s+/u).length).toBeLessThanOrEqual(10);
  });
});
