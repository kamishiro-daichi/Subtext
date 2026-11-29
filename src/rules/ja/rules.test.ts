import { describe, expect, it } from 'vitest';
import { applyPins, extractDate, extractPins, normalizeNumbers } from '..';

const now = new Date(2026, 10, 18, 12);
const context = { now, ownName: '鈴木', registeredNames: ['田中', '佐藤'] };
const kinds = (text: string) => extractPins(text, 'ja', context).map((pin) => pin.kind);

describe('日本語のピン抽出', () => {
  it('依頼から宛名と用件と期限を取り出す', () => {
    const pins = extractPins('見積もりの件 来週金曜までに田中さんお願いできますか', 'ja', context);
    expect(pins).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'request', who: '田中さん', what: '見積もり', due: '2026-11-27' }),
      expect.objectContaining({ kind: 'deadline', due: '2026-11-27', dueText: '来週金曜' }),
      expect.objectContaining({ kind: 'name', who: '田中さん', evidence: '田中さん' }),
    ]));
  });

  it('締めの挨拶や経緯の説明を除外する', () => {
    expect(kinds('よろしくお願いします')).toEqual([]);
    expect(kinds('月末までの経緯を話しました')).toEqual([]);
    expect(kinds('今日の会議は以上です')).toEqual([]);
    expect(kinds('皆さんで挨拶しました')).toEqual([]);
  });

  it('確定文の句読点が無くても質問を判別する', () => {
    expect(extractPins('鈴木さん APIの上限を確認してもらえますか', 'ja', context)).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'question_to_me', who: '鈴木さん', uncertain: false }),
      expect.objectContaining({ kind: 'request' }),
    ]));
    expect(kinds('田中さんはどう思いますか')).toEqual(['name']);
    expect(extractPins('どう思いますか', 'ja', context)[0]).toMatchObject({ kind: 'question_to_me', uncertain: true });
  });

  it('条件と否定を述語にひもづける', () => {
    expect(extractPins('法務が承認した場合だけ契約します', 'ja', context)[0]).toMatchObject({
      kind: 'condition', negated: false, condition: '法務が承認した場合だけ',
    });
    expect(extractPins('返事がなければ送らない', 'ja', context)[0]).toMatchObject({ kind: 'condition', negated: true });
  });

  it('漢数字、割合、倍、全角数字を正規化する', () => {
    expect(normalizeNumbers('四百万円、三割、２．５倍、三億二千万、八パーセント', 'ja')).toEqual([4_000_000, 0.3, 2.5, 320_000_000, 0.08]);
    expect(normalizeNumbers('マイナス十二点五', 'ja')).toEqual([-12.5]);
    expect(kinds('明日の十五時までに資料を共有してください')).toEqual(['request', 'deadline']);
  });

  it('今日、明日、月末、来週と明示の日付を正規化する', () => {
    expect(extractDate('今日', 'ja', now)?.value).toBe('2026-11-18');
    expect(extractDate('明日', 'ja', now)?.value).toBe('2026-11-19');
    expect(extractDate('月末', 'ja', now)?.value).toBe('2026-11-30');
    expect(extractDate('来週の木曜日', 'ja', now)?.value).toBe('2026-11-26');
    expect(extractDate('来月の十日', 'ja', now)?.value).toBe('2026-12-10');
    expect(extractDate('１２月３日', 'ja', now)?.value).toBe('2026-12-03');
  });

  it('期間と単独の日付を解決し、午前中を発話にある日に結びつける', () => {
    expect(extractDate('今週中', 'ja', now)?.value).toBe('2026-11-22');
    expect(extractDate('来週中', 'ja', now)?.value).toBe('2026-11-29');
    expect(extractDate('今月中', 'ja', now)?.value).toBe('2026-11-30');
    expect(extractDate('年内', 'ja', now)?.value).toBe('2026-12-31');
    expect(extractDate('週明け', 'ja', now)?.value).toBe('2026-11-23');
    expect(extractDate('明日、午前中までに', 'ja', now)).toEqual({ value: '2026-11-19', evidence: '明日、午前中' });
    expect(extractPins('請求書は十日までに提出してください', 'ja', context)).toMatchObject([
      { kind: 'request', due: '2026-12-10' }, { kind: 'deadline', due: '2026-12-10' },
    ]);
    expect(kinds('発送には十日間かかります')).toEqual(['number']);
  });

  it('丁寧な依頼や相づちを条件にせず、禁止の依頼では否定の範囲だけを残す', () => {
    expect(kinds('高橋先生 すみませんが 校正をお願いできませんか')).toEqual(['request', 'name']);
    expect(kinds('もし可能であれば予備の紙を持ってきていただけませんか')).toEqual(['request']);
    expect(kinds('ちょっとこれ取っといてくれる')).toEqual(['request']);
    expect(kinds('いや どちらでも問題ないです')).toEqual([]);
    expect(extractPins('草稿を公開しないでください', 'ja', context)).toMatchObject([
      { kind: 'request', negated: true, negationText: '公開しない' },
    ]);
    expect(kinds('確認が取れなかったら草稿を公開しないでください')).toEqual(['request', 'condition']);
  });

  it('訂正の対象が不明なら以前のピンは書き換えない', () => {
    const pins = extractPins('いや 会議室は別の部屋です。', 'ja', context);
    expect(pins).toEqual([]);
    expect(kinds('やっぱりこの方が読みやすいですね')).toEqual([]);
    const ledger = applyPins([], extractPins('明日までに資料を共有してください', 'ja', context), 0);
    expect(applyPins(ledger, pins, 5_000)[0]).toBe(ledger[0]);
  });

  it('発話の言い直しから発話中に明示された新旧の値を保つ', () => {
    expect(extractPins('えっと訂正しますケーブルは五本です', 'ja', context)).toMatchObject([
      { kind: 'correction', numbers: [5] },
    ]);
    expect(extractPins('間違えました 会議は三時ではなく四時からです', 'ja', context)).toMatchObject([
      { kind: 'correction', previous: '三時', what: '四時' },
    ]);
    expect(extractPins('あ違う 金曜じゃなくて木曜です', 'ja', context)).toMatchObject([
      { kind: 'correction', previous: '金曜', due: '2026-11-19' },
    ]);
    expect(kinds('正式版じゃなくていいですよ')).toEqual([]);
  });

  it('訂正で期限だけを書き換え前の値を残す', () => {
    const pins = extractPins('見積もりの件 来週金曜までに田中さんお願いできますか', 'ja', context);
    const ledger = applyPins([], pins, 10_000);
    const corrected = applyPins(ledger, extractPins('あ、やっぱり木曜でお願いします', 'ja', context), 12_000);
    expect(corrected.find((pin) => pin.kind === 'request')).toMatchObject({
      what: '見積もり', who: '田中さん', due: '2026-11-26', previous: '来週金曜',
    });
    expect(corrected).toHaveLength(1);
    expect(corrected[0].id).toBe(ledger[0].id);
    expect(extractPins('納期は月末ではなく来月の十日です', 'ja', context)).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'deadline', due: '2026-12-10' }),
      expect.objectContaining({ kind: 'correction' }),
    ]));
  });

  it('英数字ラベルと参照番号を外し、明示された通貨と単位を数量に残す', () => {
    expect(normalizeNumbers('会場は４F、キーはX6、受付は57番です', 'ja')).toEqual([]);
    expect(normalizeNumbers('入館証番号の下六桁は103459です', 'ja')).toEqual([]);
    expect(normalizeNumbers('バージョン2.5.1の課題は七件、全30ページです', 'ja')).toEqual([7, 30]);
    expect(normalizeNumbers('費用は$4B、利用者は40k人、検体は12mLです', 'ja')).toEqual([4_000_000_000, 40_000, 12]);
    expect(extractPins('手順は34ページにあり、配るのは六部です', 'ja', context)).toMatchObject([
      { kind: 'number', numbers: [6] },
    ]);
  });

  it('同じ種類の値を言い直し、古い値を別のピンにしない', () => {
    const count = extractPins('発注数は二十、失礼、十四です', 'ja', context);
    expect(count).toMatchObject([{ kind: 'correction', numbers: [14], previous: '二十' }]);
    expect(extractPins('倉庫は7Cですあ違います8Dです', 'ja', context)).toMatchObject([
      { kind: 'correction', what: '8D', previous: '7C' },
    ]);
    const assignee = extractPins('司会は高木先生、失礼しました、石川先生です', 'ja', context);
    expect(assignee.find((pin) => pin.kind === 'correction')).toMatchObject({ who: '石川先生', previous: '高木先生' });
    expect(assignee.filter((pin) => pin.kind === 'name').map((pin) => pin.who)).toEqual(['石川先生']);
    expect(kinds('番号は7Cです、あ、違います、石川先生です')).toEqual(['name']);
  });

  it('曜日と日付の「中に」と、曜日に続く予定名から期限を取り出す', () => {
    expect(extractPins('原稿を金曜中に送ってください', 'ja', context)).toMatchObject([
      { kind: 'request', due: '2026-11-20', dueText: '金曜中' },
      { kind: 'deadline', due: '2026-11-20', dueText: '金曜中' },
    ]);
    expect(extractPins('十九日中に確認してください', 'ja', context)).toMatchObject([
      { kind: 'request', due: '2026-11-19' },
      { kind: 'deadline', due: '2026-11-19', dueText: '十九日中' },
    ]);
    expect(extractPins('木曜の現地説明までに記録をまとめてください', 'ja', context)).toMatchObject([
      { kind: 'request', due: '2026-11-19' },
      { kind: 'deadline', due: '2026-11-19', dueText: '木曜の現地説明' },
    ]);
    expect(kinds('水曜の見学を楽しみにしています')).toEqual([]);
  });

});
