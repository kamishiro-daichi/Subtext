import { adjustDate, dateMatch, localDate, monthAndDay, monthDate, nearestMonthDay, weekdayDate, type DateMatch } from '../calendar';
import { japaneseNumber } from '../normalize';

const digits = '[0-9０-９〇零一二三四五六七八九十百千万]';
const dayNumber = `${digits}{1,3}`;
const timeOfDay = '(?:\\s*(?:[の、，,]\\s*)?(?:午前中|午後中|正午|早朝|朝|お昼|昼|夕方|夜))?';
const explicitDate = new RegExp(`(?:(${digits}{2,6})年\\s*)?(?:(${dayNumber})月\\s*|(来月|今月)(?:の)?\\s*)(${dayNumber})日(?!間)${timeOfDay}`, 'u');
const weekday = new RegExp(`(?:(来週|今週)(?:の)?\\s*)?([日月火水木金土])曜(?:日)?${timeOfDay}`, 'gu');
const monthDay = new RegExp(`(?<!${digits})(${dayNumber})日(?!間|程|ほど|くらい|目|分|数|ごと)${timeOfDay}`, 'gu');
const relativeDay = new RegExp(`(?:明後日|あさって|明日|あした|あす|今日|きょう|本日)${timeOfDay}`, 'u');
const deadlinePrefix = /(?:締(?:め)?切(?:り)?|期限|納期|期日|提出日|必着)[^、。！？]{0,14}$/u;
const deadlineSuffix = /^\s*(?:まで(?:に)?|中\s*に|必着|が\s*(?:締(?:め)?切(?:り)?|期限|納期|期日))/u;
const withinDay = /^\s*中(?=\s*(?:に|[。！？]|$))/u;
const eventAnchor = /^\s*の\s*([\p{L}\p{N}ー・]{1,24}?(?:[ \t]+[\p{L}\p{N}ー・]{1,16}?)?)\s*(?=まで(?:に)?)/u;
const notEvent = /(?:です|ます|なので|のため|ところ|過ぎ|から|より|まで|[日月火水木金土]曜)/u;

function extendDeadline(text: string, index: number, date: string, event = false): string {
  const following = text.slice(index + date.length);
  const period = withinDay.exec(following)?.[0];
  if (period) return date + period;
  const anchor = event ? eventAnchor.exec(following) : null;
  return anchor && !notEvent.test(anchor[1]) ? date + anchor[0].trimEnd() : date;
}

export function jaWeekday(text: string) {
  let first: { day: number; scope: 'next' | 'this' | 'nearest'; evidence: string } | undefined;
  for (const match of text.matchAll(weekday)) {
    const scope = match[1] === '来週' ? 'next' : match[1] === '今週' ? 'this' : 'nearest';
    const evidence = extendDeadline(text, match.index, match[0], true);
    const candidate = { day: '日月火水木金土'.indexOf(match[2]), scope, evidence } as const;
    if (evidence !== match[0] || /^\s*まで/u.test(text.slice(match.index + evidence.length))) return candidate;
    first ??= candidate;
  }
  return first;
}

export function extractJaDate(text: string, now: Date, correction = false): DateMatch | undefined {
  const exact = explicitDate.exec(text);
  if (exact) {
    const day = japaneseNumber(exact[4]);
    const relative = exact[3] && localDate(now.getFullYear(), now.getMonth() + (exact[3] === '来月' ? 1 : 0), 1);
    const date = relative
      ? monthDate(relative.getFullYear(), relative.getMonth(), day)
      : monthAndDay(now, japaneseNumber(exact[2]) - 1, day, exact[1] ? japaneseNumber(exact[1]) : undefined);
    return date ? dateMatch(date, extendDeadline(text, exact.index, exact[0])) : undefined;
  }

  const byDay = jaWeekday(text);
  if (byDay) return dateMatch(weekdayDate(now, byDay.day, byDay.scope), byDay.evidence);

  for (const match of text.matchAll(monthDay)) {
    const prefix = text.slice(0, match.index);
    const suffix = text.slice(match.index + match[0].length);
    const standalone = !prefix.trim() && /^[\s。！？]*$/u.test(suffix);
    const correctionValue = correction && /^\s*(?:で(?:す|した|お願い)|[。！？]|$)/u.test(suffix);
    if (!standalone && !correctionValue && !deadlinePrefix.test(prefix) && !deadlineSuffix.test(suffix)) continue;
    const date = nearestMonthDay(now, japaneseNumber(match[1]));
    if (date) return dateMatch(date, extendDeadline(text, match.index, match[0]));
  }

  const range = /今週中|来週中|今月中|来月中|今月末|月末|年内|年末|週明け|(?:本日|今日|きょう|当日)中|午前中|終業時|営業時間内|EOD/iu.exec(text);
  const relative = relativeDay.exec(text);
  if (relative && (!range || relative.index < range.index)) {
    const days = /^(?:明後日|あさって)/u.test(relative[0]) ? 2 : /^(?:明日|あした|あす)/u.test(relative[0]) ? 1 : 0;
    return dateMatch(adjustDate(now, days), extendDeadline(text, relative.index, relative[0]));
  }
  if (range) {
    const evidence = range[0];
    if (evidence === '今週中' || evidence === '来週中') {
      return dateMatch(weekdayDate(now, 0, evidence === '来週中' ? 'next' : 'this'), evidence);
    }
    if (/月(?:中|末)$/u.test(evidence)) {
      return dateMatch(localDate(now.getFullYear(), now.getMonth() + (evidence === '来月中' ? 2 : 1), 0), evidence);
    }
    if (evidence === '年内' || evidence === '年末') return dateMatch(localDate(now.getFullYear(), 11, 31), evidence);
    if (evidence === '週明け') return dateMatch(weekdayDate(now, 1, 'next'), evidence);
    return dateMatch(now, evidence);
  }
  return undefined;
}
