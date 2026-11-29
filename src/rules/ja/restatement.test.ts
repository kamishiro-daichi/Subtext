import { expect, it } from 'vitest';
import { plainRestatement } from '../../model/restatement';
import { extractPins } from '..';

it.each([
  ['見積もりを送ります、部長が承認した場合だけ。', '部長が承認した場合だけ、見積もりを送ります。'],
  ['資料は公開しません、契約が成立しない限り。', '契約が成立しない限り、資料は公開しません。'],
])('moves the grounded condition before its action', (source, expected) => {
  expect(plainRestatement(source, extractPins(source, 'ja'), 'ja')).toBe(expected);
});

it.each([
  ['次の訪問は水曜です。失礼、木曜です。', '水曜', '木曜'],
  ['ケーブルは五本です。失礼、七本です。', '五本', '七本'],
])('keeps only the updated value in a correction presented without a ledger row', (source, dropped, current) => {
  const result = plainRestatement(source, extractPins(source, 'ja'), 'ja');
  expect(result).toContain(current);
  expect(result).not.toContain(dropped);
});
