// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { messages } from '../i18n';
import { recordText } from './records';
import { repairCopy } from '../i18n/repair';
import { memoMessages } from '../i18n/memo';
import { memoryMessages } from '../i18n/memory';
import { MeetingSession, namedCommitment } from '../meeting';
import type { MeetingRecord } from '../store';
import { conversationMemo } from './conversation-memo';

function sessionRecord(): MeetingRecord {
  let now = Date.UTC(2026, 10, 22);
  const session = new MeetingSession('en', { ownName: 'Sam', registeredNames: ['Priya'], now: () => now });
  for (const line of [
    'Sam, please book the table for 7 p.m.', 'Actually, make it 7:30 p.m.',
    'Actually, make it 8 p.m.', 'It costs twenty-five dollars each.',
    'Priya, please bring the cake.', 'Sam, please bring plates.', 'Priya will book the hall.', 'Please send a copy to Priya.',
  ]) {
    session.ingest(line);
    now += 1000;
  }
  return { ...session.stop(), id: 'test', mode: 'meeting', language: 'en', words: ["I'm easy", "I'm easy"] };
}

describe('conversation memo', () => {
  it.each(['en', 'ja'] as const)('shows the first and final spoken values, requests, money and one phrase gloss in %s', (lang) => {
    const record = sessionRecord();
    const page = conversationMemo({ record, lang, ownName: 'Sam', asks: 2,
      onKeep: async () => {}, onDelete() {}, handled: ['correctedDate'] });
    const t = memoMessages[lang];
    const first = page.querySelector('.memo-entry')!;
    expect(first.querySelector('s')?.textContent).toMatch(/7\s+p\.m/i);
    expect(first.querySelector('mark')?.textContent).toMatch(/8\s+p\.m/i);
    const rows = [...page.querySelectorAll('.memo-entry')];
    expect(rows.some(row => row.querySelector('dt')?.textContent === 'Priya' && row.textContent?.includes('cake'))).toBe(true);
    expect(rows.some(row => row.querySelector('dt')?.textContent === 'Priya' && row.textContent?.includes('Book the hall'))).toBe(true);
    expect(rows.some(row => row.querySelector('dt')?.textContent === t.you && row.textContent?.includes('plates'))).toBe(true);
    expect(rows.some(row => row.querySelector('dt')?.textContent === t.money && /25\s+dollars/.test(row.textContent!))).toBe(true);
    expect(rows.find(row => row.textContent?.includes('copy to Priya'))?.querySelector('dt')?.textContent).toBe(t.request);
    const phrases = rows.filter(row => row.querySelector('dt')?.textContent === t.phrase);
    expect(phrases).toHaveLength(1);
    expect(phrases[0].textContent?.toLowerCase()).toContain("i'm easy");
    const win = page.querySelector('.memo-win');
    expect(win?.textContent).toContain(memoryMessages[lang].descriptions.correctedDate);
    expect(win?.textContent).toContain(t.twice);
    expect(recordText(record, messages[lang], lang)).toContain('Book the hall');
    expect(record.transcript).toBeUndefined();
  });

  it('shows an indirect reply once and keeps a separate agreement that contains the same expression', () => {
    const session = new MeetingSession('en');
    const phrase = "I'll see if I can make it";
    session.ingest(phrase + '.');
    session.ingest(phrase + ', but only if the trains run.');
    const record: MeetingRecord = { ...session.stop(), id: 'reply', mode: 'meeting', language: 'en', words: [phrase] };
    const memo = conversationMemo({ lang: 'en', record, ownName: '', asks: 0, onKeep: async () => {}, onDelete() {} });
    const entries = [...memo.querySelectorAll('.memo-entry')];
    expect(entries.filter(row => row.querySelector('dt')?.textContent === memoMessages.en.phrase)).toHaveLength(1);
    const conditions = entries.filter(row => row.querySelector('dt')?.textContent === memoMessages.en.condition);
    expect(conditions).toHaveLength(1);
    expect(conditions[0].textContent).toContain('trains run');
  });

  it('makes no success claim from an agreement, elapsed time or silence', () => {
    const page = conversationMemo({ record: sessionRecord(), lang: 'en', ownName: '', asks: 0, onKeep: async () => {}, onDelete() {} });
    expect(page.querySelector('.memo-win')?.textContent).toBe(memoMessages.en.noAsks);
  });

  it.each(['en', 'ja'] as const)('counts an open repair only after the listener confirms success in %s', (lang) => {
    const record = sessionRecord();
    const render = (confirmed: number) => conversationMemo({
      record: { ...record, repairCounts: { open: { shown: 1, confirmed } } }, lang,
      ownName: '', asks: 1, onKeep: async () => {}, onDelete() {},
    }).querySelector('.memo-win');
    expect(render(0)?.textContent).not.toContain(repairCopy[lang].caught);
    expect(render(1)?.textContent).toContain(repairCopy[lang].caught);
  });

  it('can retry a failed save and prevents simultaneous keep and delete', async () => {
    let complete: () => void;
    const keep = vi.fn().mockRejectedValueOnce(Error()).mockImplementation(() => new Promise<void>(resolve => { complete = resolve; }));
    const remove = vi.fn();
    const page = conversationMemo({ record: sessionRecord(), lang: 'en', ownName: '', asks: 1, onKeep: keep, onDelete: remove });
    const [save, discard] = page.querySelectorAll<HTMLButtonElement>('.memo-actions button');
    save.click();
    await vi.waitFor(() => expect(save.disabled).toBe(false));
    expect(page.querySelector('[role=alert]')?.textContent).toBe(memoMessages.en.saveFailed);
    save.click(); save.click(); discard.click();
    expect(keep).toHaveBeenCalledTimes(2);
    expect(remove).not.toHaveBeenCalled();
    complete!();
  });
});

it.each([
  ['en', 'Priya will order after she arrives.', 'Order after she arrives'],
  ['en', "Priya'll book the hall.", 'Book the hall'],
  ['ja', 'Priyaさんが会場を予約します。', '会場を予約します'],
  ['ja', 'Priyaは後で注文する予定です。', '後で注文する予定です'],
] as const)('shows a named commitment only when the person is the explicit subject: %s %s', (lang, evidence, action) => {
  expect(namedCommitment(evidence, 'Priya', lang)).toBe(action);
});

it('does not turn a mentioned name or a question into an agreement', () => {
  for (const evidence of ['Please check if Priya is bringing plates.', 'Priya, will you bring plates?', 'I saw Priya.', 'Priya will bring plates?']) {
    expect(namedCommitment(evidence, 'Priya', 'en')).toBeUndefined();
  }
});

describe('went by fast and one line to confirm', () => {
  function crowdedRecord(): MeetingRecord {
    let now = Date.UTC(2026, 10, 25, 9);
    const session = new MeetingSession('en', { ownName: 'Sam', now: () => now });
    session.ingest('Sam, could you send the report by Friday?');
    now += 2000;
    session.ingest('And the budget is 40 dollars.');
    now += 60_000;
    session.ingest('Priya will book the room.');
    return { ...session.stop(), id: 'fast', mode: 'meeting', language: 'en', words: [] };
  }

  it('marks pins said close together, describes the moment, and offers exactly one readback line', () => {
    const page = conversationMemo({ record: crowdedRecord(), lang: 'en', ownName: 'Sam', asks: 0,
      onKeep: async () => {}, onDelete() {} });
    expect(page.querySelectorAll('.memo-fast').length).toBeGreaterThan(0);
    expect(page.textContent).not.toMatch(/you missed/i);
    const confirms = page.querySelectorAll('.memo-confirm');
    expect(confirms).toHaveLength(1);
    expect(confirms[0].querySelector('q')?.textContent).toMatch(/^Just to confirm: .*Friday\?$/);
    expect(confirms[0].getAttribute('lang')).toBe('en');
  });

  it('offers no readback line when nothing went by fast', () => {
    let now = Date.UTC(2026, 10, 25, 9);
    const session = new MeetingSession('en', { ownName: 'Sam', now: () => now });
    session.ingest('Sam, could you send the report by Friday?');
    now += 60_000;
    session.ingest('Priya will book the room.');
    const record: MeetingRecord = { ...session.stop(), id: 'calm', mode: 'meeting', language: 'en', words: [] };
    const page = conversationMemo({ record, lang: 'en', ownName: 'Sam', asks: 0, onKeep: async () => {}, onDelete() {} });
    expect(page.querySelector('.memo-confirm')).toBeNull();
  });
});

it('groups the memo by topic with a time heading only when there is more than one topic', () => {
  let now = Date.UTC(2026, 10, 25, 9);
  const session = new MeetingSession('en', { ownName: 'Sam', now: () => now });
  session.ingest('Sam, could you send the report by Friday?');
  now += 60_000;
  session.ingest('Next, Priya will book the room for Monday.');
  const record: MeetingRecord = { ...session.stop(), id: 'topics', mode: 'meeting', language: 'en', words: [] };
  const page = conversationMemo({ record, lang: 'en', ownName: 'Sam', asks: 0, onKeep: async () => {}, onDelete() {} });
  expect(page.querySelectorAll('.memo-topic')).toHaveLength(2);
  const single: MeetingRecord = { ...record, pins: record.pins.slice(0, 1) };
  expect(conversationMemo({ record: single, lang: 'en', ownName: 'Sam', asks: 0, onKeep: async () => {}, onDelete() {} })
    .querySelector('.memo-topic')).toBeNull();
});

it('marks what was said with the conversation language inside a Japanese interface', () => {
  const session = new MeetingSession('en', { ownName: 'Sam' });
  session.ingest('Sam, could you send the report by Friday?');
  const record: MeetingRecord = { ...session.stop(), id: 'lang', mode: 'meeting', language: 'en', words: [] };
  const page = conversationMemo({ record, lang: 'ja', ownName: 'Sam', asks: 0, onKeep: async () => {}, onDelete() {} });
  const value = page.querySelector<HTMLElement>('.memo-entry dd > :is(strong, mark)');
  expect(value?.lang).toBe('en');
  expect(page.querySelector<HTMLElement>('.memo-entry dt')?.lang).toBe('');
});

describe('how it ran', () => {
  it('says where AI ran and that the conversation stayed on the device, without counting help or asks', async () => {
    const { aiUseLines } = await import('./conversation-memo');
    expect(aiUseLines({ onDevice: 0, cloud: 0, available: false }, 'meeting', 'en'))
      .toEqual(['AI was off on this device. The rules covered this conversation.', 'Nothing from this conversation left this device.']);
    expect(aiUseLines({ onDevice: 0, cloud: 0, available: true }, 'meeting', 'en')[0]).toBe('AI was not needed. The rules covered this conversation.');
    expect(aiUseLines({ onDevice: 1, cloud: 0, available: true }, 'meeting', 'en')[0]).toBe('AI rewrote the 1 line where you needed the most help, on this device.');
    expect(aiUseLines({ onDevice: 3, cloud: 0, available: true }, 'meeting', 'en')[0]).toBe('AI rewrote the 3 lines where you needed the most help, all on this device.');
    expect(aiUseLines({ onDevice: 1, cloud: 2, available: true }, 'demo', 'en'))
      .toEqual(['AI rewrote the 3 lines where you needed the most help: 1 on this device, 2 in the cloud.', 'Only the fictional demo lines went to the cloud.']);
    expect(aiUseLines({ onDevice: 2, cloud: 0, available: true }, 'meeting', 'ja')[1]).toBe('この会話の言葉は、端末の外に出ていません。');
  });

  it('renders the section in the memo only when the caller reports AI use', () => {
    const session = new MeetingSession('en', { ownName: 'Sam' });
    session.ingest('Sam, could you send the report by Friday?');
    const record: MeetingRecord = { ...session.stop(), id: 'ran', mode: 'meeting', language: 'en', words: [] };
    const base = { record, lang: 'en' as const, ownName: 'Sam', asks: 0, onKeep: async () => {}, onDelete() {} };
    expect(conversationMemo(base).querySelector('.memo-ran')).toBeNull();
    const page = conversationMemo({ ...base, ai: { onDevice: 1, cloud: 0, available: true } });
    expect(page.querySelector('.memo-ran h2')?.textContent).toBe('How it ran');
    expect(page.querySelectorAll('.memo-ran p')).toHaveLength(2);
  });

  it('shows where the words went at once and fills the AI line when the device check settles', async () => {
    const session = new MeetingSession('en', { ownName: 'Sam' });
    session.ingest('Sam, could you send the report by Friday?');
    const record: MeetingRecord = { ...session.stop(), id: 'later', mode: 'meeting', language: 'en', words: [] };
    let settle: (ready: boolean) => void = () => {};
    const available = new Promise<boolean>((resolve) => { settle = resolve; });
    const page = conversationMemo({
      record, lang: 'en', ownName: 'Sam', asks: 0, onKeep: async () => {}, onDelete() {},
      ai: { onDevice: 0, cloud: 0, available },
    });
    const [aiLine, wordsLine] = [...page.querySelectorAll<HTMLElement>('.memo-ran p')];
    expect(wordsLine?.textContent).toBe('Nothing from this conversation left this device.');
    expect(aiLine?.hidden).toBe(true);
    settle(false);
    await available;
    expect(aiLine?.hidden).toBe(false);
    expect(aiLine?.textContent).toBe('AI was off on this device. The rules covered this conversation.');
  });
});
