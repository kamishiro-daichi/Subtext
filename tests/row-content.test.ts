// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { messages, type Language } from '../src/i18n';
import { pinValueText, presentPin, renderLedgerRow } from '../src/ui/pin-value';

type RowPin = Parameters<typeof presentPin>[0];
const at = Date.parse('2026-11-21T10:00:00Z');

function pin(fields: Omit<RowPin, 'id' | 'at' | 'confidence'>): RowPin {
  return { id: 'test-row', at, confidence: 0.9, ...fields };
}

function row(fields: Omit<RowPin, 'id' | 'at' | 'confidence'>, lang: Language) {
  return renderLedgerRow(pin(fields), { copy: messages[lang], lang, includeOriginal: false });
}

describe('structured bilingual ledger content', () => {
  it.each([
    ['en', 'Rin', 'Rin, would you mind pulling the latest numbers?', 'mind pulling the latest numbers', 'Would you mind pulling the latest numbers?'],
    ['ja', '田中さん', '田中さん、ログを洗ってください。', 'ログを洗って', 'ログを洗ってください'],
  ] as const)('keeps the complete spoken request when a cleaned %s clause is uncertain', (lang, who, evidence, what, expected) => {
    const rendered = row({ kind: 'request', who, evidence, what }, lang);
    expect(rendered.querySelector('.row-who')?.textContent).toBe(who);
    expect(rendered.querySelector('.row-what')?.textContent).toBe(expected);
    expect(rendered.querySelector('.row-what')?.textContent).not.toContain(who);
    expect(rendered.textContent).not.toContain('·');
  });

  it.each([
    ['en', 'Please send the report by tomorrow.', 'send the report', 'tomorrow', 'Send the report', 'tomorrow', 'Sun 22 Nov'],
    ['ja', '明日までに資料を共有してください。', '資料を共有して', '明日', '資料を共有する', '明日までに', '11月22日（日）'],
  ] as const)('uses a full %s request clause with separate spoken and resolved dates', (lang, evidence, what, dueText, clause, spoken, date) => {
    const fields = { kind: 'request', evidence, what, dueText, due: '2026-11-22' } as const;
    const rendered = row(fields, lang);
    const when = rendered.querySelector('.row-when');
    expect(rendered.querySelector('.row-what')?.textContent).toBe(clause);
    expect(when?.querySelector('mark')?.textContent).toBe(spoken);
    expect(when?.querySelector<HTMLTimeElement>('.row-date time')?.dateTime).toBe('2026-11-22');
    expect(when?.querySelector('small')?.textContent).toBe(date);
    expect(pinValueText(presentPin(pin(fields), lang), messages[lang], lang)).toContain(date);
  });

  it.each([
    ['en', 'The review is due by the end of the month.', 'end of the month', 'The review is due', 'By noon.', 'noon'],
    ['ja', 'レビューの締め切りは月末です。', '月末', 'レビューの締め切り', '午前中です。', '午前中'],
  ] as const)('preserves the %s deadline subject and marks a bare spoken deadline in place', (lang, evidence, dueText, subject, bare, bareDue) => {
    const withSubject = row({ kind: 'deadline', evidence, dueText, due: '2026-11-30' }, lang);
    expect(withSubject.querySelector('.row-what')?.textContent).toBe(subject);
    expect(withSubject.querySelector('.row-when mark')?.textContent).toBe(dueText);
    const withoutSubject = row({ kind: 'deadline', evidence: bare, dueText: bareDue }, lang);
    expect(withoutSubject.querySelector('.row-what mark')?.textContent).toBe(bareDue);
    expect(withoutSubject.querySelectorAll('mark')).toHaveLength(1);
    expect(withoutSubject.querySelector('.row-date')).toBeNull();
  });

  it.each([
    ['en', 'We will sign the contract only if Legal approves.', 'only if Legal approves'],
    ['ja', '先方が承認した場合は書類を送ります。', '先方が承認した場合は'],
  ] as const)('underlines only the %s conditional clause', (lang, evidence, condition) => {
    const rendered = row({ kind: 'condition', evidence, condition }, lang);
    expect(rendered.querySelector('.catch')?.textContent).toBe(condition);
    expect(rendered.querySelector('.row-what')?.textContent).not.toBe(condition);
  });

  it.each([
    ['en', 'We do not publish the baseline before sign-off.', 'do not'],
    ['ja', 'サインオフまではベースラインを公開しないでください。', '公開しない'],
  ] as const)('does not repeat the %s negative clause and underlines only its scope', (lang, evidence, negationText) => {
    const rendered = row({ kind: 'condition', evidence, negationText, negated: true, condition: evidence }, lang);
    const what = rendered.querySelector('.row-what')?.textContent;
    expect(rendered.querySelector('.catch')?.textContent).toBe(negationText);
    expect(what?.split(negationText)).toHaveLength(2);
    expect(what).toBe(evidence.replace(/[.。]$/u, ''));
  });

  it('marks the English negation cue itself when the rule span includes its predicate', () => {
    const rendered = row({ kind: 'condition', evidence: 'We do not publish the baseline.',
      condition: 'do not publish', negationText: 'do not publish', negated: true,
    }, 'en');
    expect(rendered.querySelector('.catch')?.textContent).toBe('do not');
  });

  it.each([
    ['en', 'The review budget is twelve thousand dollars.', 12000, '12,000\u00a0dollars', 'Latency fell by 25 percent in the trial.', '25%'],
    ['ja', '予算は十二万円です。', 120000, '120,000円', '試行で遅延が二十五パーセント下がりました。', '25%'],
  ] as const)('formats and emphasizes %s figures while retaining units and the rest of the clause', (lang, evidence, amount, formatted, ratio, percent) => {
    const budget = row({ kind: 'number', evidence, numbers: [amount] }, lang);
    expect(budget.querySelector('.figure')?.textContent).toBe(formatted);
    expect(budget.querySelector('.row-what')?.textContent).not.toBe(formatted);
    const latency = row({ kind: 'number', evidence: ratio, numbers: [0.25] }, lang);
    expect(latency.querySelector('.figure')?.textContent).toBe(percent);
    expect(latency.querySelector('mark')).toBeNull();
  });

  it.each([
    ['en', 'Ms. Vale, please send by next Friday.', 'Ms. Vale, please send by next Thursday.', 'Ms. Vale', 'Please send', 'next Friday', 'next Thursday'],
    ['ja', '田中さん、来週金曜までに送ってください。', '田中さん、来週木曜までに送ってください。', '田中さん', '送ってください', '来週金曜', '来週木曜'],
  ] as const)('keeps the correction by the %s due date and preserves raw evidence', (lang, evidence, displayText, who, what, previous, dueText) => {
    const revisedAt = at + 30_000;
    const render = renderLedgerRow(pin({ kind: 'request', who, evidence, displayText,
      previous, previousSlot: 'due', dueText, due: '2026-11-26', revisedAt,
    }), { copy: messages[lang], lang });
    expect(render.querySelector('.row-who')?.textContent).toBe(who);
    expect(render.querySelector('.row-what')?.textContent).toBe(what);
    expect(render.querySelector('.row-when del')?.textContent).toBe(previous);
    expect(render.querySelector('.changed time')?.getAttribute('datetime')).toBe(new Date(revisedAt).toISOString());
    expect(render.querySelector('.row-original-panel p')?.textContent).toBe(evidence);
    expect(render.querySelector('.row-what')?.textContent).not.toContain(previous);
  });

  it('keeps a corrected quantity next to the clause even if the same row has a deadline', () => {
    const rendered = row({ kind: 'request', evidence: 'Please send five copies by tomorrow.', what: 'send ten copies',
      previous: 'five', previousSlot: 'numbers', numbers: [10], dueText: 'tomorrow', due: '2026-11-22', revisedAt: at,
      displayText: 'Please send ten copies by tomorrow.',
    }, 'en');
    expect(rendered.querySelector('.row-what .figure')?.textContent).toBe('10 copies');
    expect(rendered.querySelector('.row-what del')?.textContent).toBe('5');
    expect(rendered.querySelector('.row-when del')).toBeNull();
  });

  it.each(['rina what do you think about the release', 'rina what do you think about the release ?'])(
    'uses English sentence case and one adjoining question mark for %s',
    (evidence) => {
      const rendered = row({ kind: 'question_to_me', evidence }, 'en');
      expect(rendered.querySelector('.row-what')?.textContent).toBe('Rina what do you think about the release?');
    },
  );

  it('strips correction cues and old dates from its sentence without dropping the date link', () => {
    const rendered = row({
      kind: 'correction', evidence: 'wait no the rehearsal is on wednesday not tuesday',
      dueText: 'wednesday', due: '2026-11-25', previous: 'tuesday', previousSlot: 'due',
    }, 'en');
    expect(rendered.querySelector('.row-what')?.textContent).toBe('The rehearsal is on');
    expect(rendered.querySelector('.row-when mark')?.textContent).toBe('wednesday');
    expect(rendered.querySelector('.row-when del')?.textContent).toBe('tuesday');
  });

  it('strips a Japanese correction cue and keeps the current and previous dates marked', () => {
    const rendered = row({
      kind: 'correction', evidence: 'あ、違います、木曜です。',
      dueText: '木曜', due: '2026-11-26', previous: '水曜', previousSlot: 'due',
    }, 'ja');
    expect(rendered.querySelector('.row-what')?.textContent).toBe('木曜です。');
    expect(rendered.querySelector('mark')?.textContent).toBe('木曜');
    expect(rendered.querySelector('del')?.textContent).toBe('水曜');
  });

  it.each([
    ["It's Lio, sorry, Mara who owns the report.", 'Lio', "It's Mara who owns the report", 'Mara'],
    ["It's Lio, scratch that, Mara who owns the report.", 'Lio', "It's Mara who owns the report", 'Mara'],
  ])('keeps the subject and suffix around a same-type name repair', (evidence, previous, what, who) => {
    const render = renderLedgerRow(pin({ kind: 'correction', evidence, previous, previousSlot: 'who', who }),
      { copy: messages.en, lang: 'en' });
    expect(render.querySelector('.row-what')?.textContent).toBe(what + ' ' + previous + ' ' + messages.en.pinChanged);
    expect(render.querySelector('del')?.textContent).toBe(previous);
    expect(render.querySelector('.row-original-panel p')?.textContent).toBe(evidence);
  });

  it.each([
    ['I said sixty, I meant sixteen.', 'sixty', '16'],
    ['We need sixty copies, I meant sixteen.', 'sixty', 'We need 16 copies'],
    ['We need sixty copies, I meant sixteen boxes.', 'sixty', 'We need 16 boxes'],
    ["it's not thirty it's sixteen", 'thirty', "It's 16"],
  ])('replaces the old number while retaining any substantive wording', (evidence, previous, what) => {
    const render = renderLedgerRow(pin({ kind: 'correction', evidence, previous, previousSlot: 'numbers', numbers: [16] }),
      { copy: messages.en, lang: 'en' });
    const priorFigure = previous === 'thirty' ? '30' : '60';
    expect(render.querySelector('.row-what')?.textContent).toBe(what + ' ' + priorFigure + ' ' + messages.en.pinChanged);
    expect(render.querySelector('del')?.textContent).toBe(priorFigure);
    expect(render.querySelector('.row-original-panel p')?.textContent).toBe(evidence);
  });

  it('keeps the Japanese subject and suffix while removing the repair cue', () => {
    const evidence = '担当は松本さん、失礼、橋本さんです。';
    const render = renderLedgerRow(pin({
      kind: 'correction', evidence, previous: '松本さん', previousSlot: 'who', who: '橋本さん',
    }), { copy: messages.ja, lang: 'ja' });
    expect(render.querySelector('.row-what')?.textContent).toBe('担当は橋本さんです 松本さん 変更');
    expect(render.querySelector('.row-original-panel p')?.textContent).toBe(evidence);
  });

  it('uses the exact before-and-after original to clean a synthesized inline repair', () => {
    const evidence = "it's Monday, sorry, Tuesday";
    const render = renderLedgerRow(pin({
      kind: 'deadline', evidence, displayText: "it's Tuesday, sorry, Tuesday", dueText: 'Tuesday',
      due: '2026-11-24', previous: 'Monday', previousSlot: 'due', revisedAt: at,
    }), { copy: messages.en, lang: 'en', includeChangedAt: false });
    expect(render.querySelector('.row-what')?.textContent).toBe("It's");
    expect(render.querySelector('mark')?.textContent).toBe('Tuesday');
    expect(render.querySelector('del')?.textContent).toBe('Monday');
    expect(render.querySelector('.row-original-panel p')?.textContent).toBe(evidence);
  });

  it('puts the spoken date before the question mark in copied text', () => {
    const value = presentPin(pin({
      kind: 'question_to_me', evidence: 'Check the backlog by tomorrow ?', what: 'Check the backlog',
      dueText: 'tomorrow', due: '2026-11-22',
    }), 'en');
    expect(value.what).toBe('Check the backlog?');
    expect(pinValueText(value, messages.en, 'en')).toBe('Check the backlog tomorrow? (Sun 22 Nov)');
  });

  it('keeps subject negation when a date is corrected', () => {
    const rendered = row({
      kind: 'condition', evidence: 'no one may start before tuesday',
      displayText: 'no one may start before wednesday',
      condition: 'no one', negationText: 'no one', negated: true,
      previous: 'tuesday', previousSlot: 'due', dueText: 'wednesday', due: '2026-11-25',
    }, 'en');
    expect(rendered.querySelector('.row-what')?.textContent).toBe('No one may start');
    expect(rendered.querySelector('.catch')?.textContent).toBe('No one');
  });

  it('provides the reusable markup for terms and the Start example', () => {
    const onTerm = vi.fn();
    const rendered = renderLedgerRow(pin({ kind: 'request', who: 'Ms. Vale', what: 'send the vendor estimate',
      evidence: 'Ms. Vale, could you send the vendor estimate by tomorrow?', dueText: 'tomorrow',
    }), { copy: messages.en, lang: 'en', includeKind: false, includeOriginal: false, onTerm });
    expect(Array.from(rendered.children, (child) => child.className)).toEqual(['row-who', 'row-what', 'row-when']);
    expect(rendered.querySelector('.row-what')?.textContent).toBe('Send the vendor estimate');
    const term = rendered.querySelector<HTMLAnchorElement>('a.term-inline');
    term?.click();
    expect(onTerm).toHaveBeenCalledExactlyOnceWith('Vendor', term);
  });
});
