import { Temporal } from 'temporal-polyfill';

/** A calendar month as `"YYYY-MM"`. */
export type YearMonth = string;
export type Week = 1 | 2 | 3 | 4 | 5;

const YM = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function parseYm(ym: YearMonth): { year: number; month: number } {
  const match = YM.exec(ym);
  if (!match) throw new RangeError(`Invalid year-month "${ym}", expected YYYY-MM`);
  return { year: Number(match[1]), month: Number(match[2]) };
}

export function addMonths(ym: YearMonth, n: number): YearMonth {
  if (!Number.isInteger(n)) throw new RangeError(`Month count must be an integer, got ${n}`);
  const { year, month } = parseYm(ym);
  const total = year * 12 + (month - 1) + n;
  const newYear = Math.floor(total / 12);
  const newMonth = total - newYear * 12 + 1;
  return `${String(newYear).padStart(4, '0')}-${String(newMonth).padStart(2, '0')}`;
}

/** Spec §5.1: from this month on, months are whole Monday–Sunday weeks. */
export const WEEKS_FROM: YearMonth = '2026-12';

/** The first day that belongs to month `ym`: the Monday of the week with its 1st, or the 1st. */
export function monthStart(ym: YearMonth): string {
  const { year, month } = parseYm(ym);
  const first = Temporal.PlainDate.from({ year, month, day: 1 });
  // ISO day of week: Monday is 1.
  return ym < WEEKS_FROM
    ? first.toString()
    : first.subtract({ days: first.dayOfWeek - 1 }).toString();
}

/** The last day that belongs to month `ym`: the day before the next month starts. */
export function monthEnd(ym: YearMonth): string {
  return Temporal.PlainDate.from(monthStart(addMonths(ym, 1)))
    .subtract({ days: 1 })
    .toString();
}

/** Spec §5.1: the month a date belongs to. */
export function monthOf(date: Temporal.PlainDate): YearMonth {
  const calendar = date.toPlainYearMonth().toString();
  const next = addMonths(calendar, 1);
  // "YYYY-MM-DD" strings sort in calendar order.
  return date.toString() >= monthStart(next) ? next : calendar;
}

/** The month a "YYYY-MM-DD" date belongs to. */
export function monthOfDate(date: string): YearMonth {
  return monthOf(Temporal.PlainDate.from(date));
}

/** The week of a day of the month by calendar days: 1–7, 8–14, 15–21, and 22 on. */
export function calendarWeek(dayOfMonth: number): 1 | 2 | 3 | 4 {
  if (dayOfMonth <= 7) return 1;
  if (dayOfMonth <= 14) return 2;
  if (dayOfMonth <= 21) return 3;
  return 4;
}

export function daysInMonth(ym: YearMonth): number {
  const { year, month } = parseYm(ym);
  return Temporal.PlainYearMonth.from({ year, month }).daysInMonth;
}

/** Spec §5.1: the date's week within its month. */
export function week(date: Temporal.PlainDate): Week {
  const ym = monthOf(date);
  if (ym < WEEKS_FROM) return calendarWeek(date.day);
  const day = Temporal.PlainDate.from(monthStart(ym)).until(date).days;
  return ((day - (day % 7)) / 7 + 1) as Week;
}

/** The weeks month `ym` has: 4, or 5 for some months made of whole weeks. */
export function weeksIn(ym: YearMonth): Week[] {
  return ym >= WEEKS_FROM && week(Temporal.PlainDate.from(monthEnd(ym))) === 5
    ? [1, 2, 3, 4, 5]
    : [1, 2, 3, 4];
}

/** The week of month `ym` to list a date in: one before or after the month goes to its end. */
export function weekOfMonth(ym: YearMonth, date: string): Week {
  if (date < monthStart(ym)) return 1;
  const last = monthEnd(ym);
  return week(Temporal.PlainDate.from(date > last ? last : date));
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** "Nov 18" from "2026-11-18". */
export function formatMonthDay(date: string): string {
  const { month, day } = Temporal.PlainDate.from(date);
  return `${SHORT_MONTHS[month - 1]} ${day}`;
}

/** "Wed, Nov 18" from "2026-11-18". */
export function formatShortDate(date: string): string {
  const { dayOfWeek, month, day } = Temporal.PlainDate.from(date);
  return `${WEEKDAYS[dayOfWeek - 1]}, ${SHORT_MONTHS[month - 1]} ${day}`;
}

/** The first and last day of a month's week. */
export function weekDates(ym: YearMonth, n: Week): { start: string; end: string } {
  const start = Temporal.PlainDate.from(monthStart(ym)).add({ weeks: n - 1 });
  // Before weeks make the months, week 4 runs to the end of the month.
  const end = ym < WEEKS_FROM && n === 4 ? monthEnd(ym) : start.add({ days: 6 }).toString();
  return { start: start.toString(), end };
}

/** Spec §5.1: a week's dates, as "Nov 15 – 21" or "Nov 30 – Dec 6". */
export function weekRangeText(ym: YearMonth, n: Week): string {
  const { start, end } = weekDates(ym, n);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return `${formatMonthDay(start)} – ${sameMonth ? Number(end.slice(8)) : formatMonthDay(end)}`;
}

/** The date `weeks` whole weeks after `date` (before it, when negative). */
export function shiftWeeks(date: string, weeks: number): string {
  return Temporal.PlainDate.from(date).add({ weeks }).toString();
}

/** The date `days` after `date`. */
export function shiftDays(date: string, days: number): string {
  return Temporal.PlainDate.from(date).add({ days }).toString();
}
