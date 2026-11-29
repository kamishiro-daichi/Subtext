export interface DateMatch {
  value?: string;
  evidence: string;
}

export function localDate(year: number, month: number, date: number): Date {
  const result = new Date(2000, 0, 1, 12);
  result.setFullYear(year, month, date);
  return result;
}

export function localISO(date: Date): string {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function dateMatch(date: Date, evidence: string): DateMatch {
  return { value: localISO(date), evidence };
}

export function adjustDate(now: Date, days: number): Date {
  return localDate(now.getFullYear(), now.getMonth(), now.getDate() + days);
}

export function monthDate(year: number, month: number, day: number): Date | undefined {
  const date = localDate(year, month, day);
  return date.getDate() === day && date.getMonth() === month ? date : undefined;
}

export function monthAndDay(now: Date, month: number, day: number, year?: number): Date | undefined {
  const thisYear = monthDate(year ?? now.getFullYear(), month, day);
  if (year !== undefined || !thisYear || localISO(thisYear) >= localISO(now)) return thisYear;
  return monthDate(now.getFullYear() + 1, month, day);
}

export function weekdayDate(now: Date, weekday: number, scope: 'next' | 'this' | 'nearest'): Date {
  if (scope === 'nearest') return adjustDate(now, (7 + weekday - now.getDay()) % 7);
  const fromMonday = (now.getDay() + 6) % 7;
  const targetFromMonday = (weekday + 6) % 7;
  return adjustDate(now, targetFromMonday - fromMonday + (scope === 'next' ? 7 : 0));
}

export function nearestMonthDay(now: Date, day: number): Date | undefined {
  if (day < 1 || day > 31) return undefined;
  for (let advance = 0; advance < 12; advance++) {
    const month = localDate(now.getFullYear(), now.getMonth() + advance, 1);
    const match = monthDate(month.getFullYear(), month.getMonth(), day);
    if (match && localISO(match) >= localISO(now)) return match;
  }
  return undefined;
}
