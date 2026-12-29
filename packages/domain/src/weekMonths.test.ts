import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import { billEditDraftError, billWeeks } from './billsPage';
import {
  calendarWeek,
  monthEnd,
  monthOf,
  monthOfDate,
  monthStart,
  week,
  weekOfMonth,
  weekRangeText,
  weeksIn,
} from './dates';
import { forecastEnd, forecastNote } from './forecast';
import { moveWeekCards, weeksDoneText, type IncomeData } from './incomePage';
import { investmentIncome } from './investmentIncome';
import { otherIncomeForMonth } from './otherIncome';
import { paydaysForMonth, type PaySchedule } from './paydays';
import { quickAddLandedText, quickAddMonth, quickAddPreviewText } from './quickAdd';
import { nextDueDate } from './recurringOverview';

const day = (date: string) => Temporal.PlainDate.from(date);
const place = (date: string) => [monthOf(day(date)), week(day(date))];

describe('P4-09 months follow weeks (spec §5.1)', () => {
  it('December 2026 runs Nov 30 – Dec 27 in 4 weeks', () => {
    expect([monthStart('2026-12'), monthEnd('2026-12')]).toEqual(['2026-11-30', '2026-12-27']);
    expect(weeksIn('2026-12')).toEqual([1, 2, 3, 4]);
  });

  it('January 2027 runs Dec 28 – Jan 31 in 5 weeks', () => {
    expect([monthStart('2027-01'), monthEnd('2027-01')]).toEqual(['2026-12-28', '2027-01-31']);
    expect(weeksIn('2027-01')).toEqual([1, 2, 3, 4, 5]);
  });

  it('puts a date in the month and week of its Monday-to-Sunday week', () => {
    expect(place('2026-11-30')).toEqual(['2026-12', 1]);
    expect(place('2026-12-06')).toEqual(['2026-12', 1]);
    expect(place('2026-12-07')).toEqual(['2026-12', 2]);
    expect(place('2026-12-27')).toEqual(['2026-12', 4]);
    expect(place('2026-12-28')).toEqual(['2027-01', 1]);
    expect(place('2027-01-31')).toEqual(['2027-01', 5]);
    expect(monthOfDate('2026-12-28')).toBe('2027-01');
  });

  it('shows a week’s dates, across a month end where it must', () => {
    expect(weekRangeText('2026-12', 1)).toBe('Nov 30 – Dec 6');
    expect(weekRangeText('2026-12', 2)).toBe('Dec 7 – 13');
    expect(weekRangeText('2027-01', 5)).toBe('Jan 25 – 31');
    expect(weekRangeText('2026-11', 4)).toBe('Nov 22 – 29');
    expect(weekRangeText('2026-10', 4)).toBe('Oct 22 – 31');
  });

  it('leaves every month before December 2026 as it was, November ending on the 29th', () => {
    for (
      let date = day('2025-01-01');
      Temporal.PlainDate.compare(date, day('2026-11-29')) <= 0;
      date = date.add({ days: 1 })
    ) {
      const text = date.toString();
      const old = date.day <= 7 ? 1 : date.day <= 14 ? 2 : date.day <= 21 ? 3 : 4;
      expect([text, monthOfDate(text), week(date)]).toEqual([text, text.slice(0, 7), old]);
    }
    expect([monthStart('2026-11'), monthEnd('2026-11')]).toEqual(['2026-11-01', '2026-11-29']);
    expect(weeksIn('2026-11')).toEqual([1, 2, 3, 4]);
    expect(monthEnd('2026-10')).toBe('2026-10-31');
  });

  it('lists a date outside its month’s weeks in the nearest one', () => {
    expect(weekOfMonth('2026-12', '2026-12-28')).toBe(4);
    expect(weekOfMonth('2026-11', '2026-11-30')).toBe(4);
    expect(weekOfMonth('2027-01', '2026-12-28')).toBe(1);
    expect(weekOfMonth('2027-01', '2026-12-01')).toBe(1);
  });

  it('still groups a recurring bill’s due day by calendar weeks', () => {
    expect([1, 7, 8, 14, 15, 21, 22, 28].map(calendarWeek)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it('keeps a recurring bill due Dec 28 in December’s last week', () => {
    const bill = (dueDate: string) => ({
      name: 'Streaming',
      dueDate,
      estimateCents: 100,
      actualCents: null,
      paid: false,
      kind: 'recurring' as const,
      categoryId: 'c',
    });

    const december = billWeeks([bill('2026-12-28')], '2026-12', '2026-12-07');
    expect(december.map((w) => w.bills.length)).toEqual([0, 0, 0, 1]);
    const january = billWeeks([bill('2027-01-28')], '2027-01', '2026-12-29');
    expect(january.map((w) => w.bills.length)).toEqual([0, 0, 0, 0, 1]);
    expect(january[0]).toMatchObject({ isCurrent: true, range: 'Dec 28 – Jan 3' });
  });
});

describe('P4-09 dated money follows its week', () => {
  const dividend = (date: string, amountCents: number) => ({
    date,
    amountCents,
    incomeType: 'weekly' as const,
  });

  it('counts a Nov 30 dividend in December week 1, and not in November', () => {
    const sources = { trades: [], dividends: [dividend('2026-11-30', 500)] };

    expect(investmentIncome('2026-12', sources).weeks[1].totalCents).toBe(500);
    expect(investmentIncome('2026-11', sources).totalCents).toBe(0);
  });

  it('adds up a fifth week', () => {
    const sources = { trades: [], dividends: [dividend('2027-01-29', 700)] };

    expect(investmentIncome('2027-01', sources).weeks[5].totalCents).toBe(700);
    expect(investmentIncome('2027-01', sources).totalCents).toBe(700);
  });

  const everyMonday: PaySchedule = { frequency: 'weekly', anchorDate: day('2026-11-02') };
  const paid = (schedule: PaySchedule, ym: string) => paydaysForMonth(schedule, ym).map(String);

  it('pays a Nov 30 payday in December', () => {
    expect(paid(everyMonday, '2026-12')).toEqual([
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
      '2026-12-21',
    ]);
    expect(paid(everyMonday, '2026-11')).not.toContain('2026-11-30');
    expect(paid(everyMonday, '2027-01')).toHaveLength(5);
  });

  it('still pays Dec 4 and Dec 18 in December (T24)', () => {
    const biweekly: PaySchedule = { frequency: 'biweekly', anchorDate: day('2026-11-06') };

    expect(paid(biweekly, '2026-12')).toEqual(['2026-12-04', '2026-12-18']);
  });

  it('gives every payday of a year to exactly one month', () => {
    const months = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);
    const all = months.flatMap((ym) => paid(everyMonday, ym));

    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(52);
    expect(all[0]).toBe('2026-12-28');
  });
});

describe('P4-09 editing a bill', () => {
  const draft = (date: string) => ({ name: 'Tires', amountText: '60', date, categoryId: 'c' });

  it('lets a one-time bill of December be dated Nov 30, not Dec 28', () => {
    expect(billEditDraftError(draft('2026-11-30'), '2026-12')).toBeUndefined();
    expect(billEditDraftError(draft('2026-12-28'), '2026-12')).toContain('December');
  });

  it('keeps a recurring bill to its calendar month', () => {
    expect(billEditDraftError(draft('2026-12-28'), '2026-12', 'recurring')).toBeUndefined();
    expect(billEditDraftError(draft('2026-11-30'), '2026-12', 'recurring')).toContain('December');
  });
});

describe('P4-09 a five-week month', () => {
  const january: IncomeData = {
    today: '2027-01-27',
    ym: '2027-01',
    status: 'open',
    trades: [],
    payments: [],
    holdings: [],
    settings: (['options', 'weekly', 'monthly'] as const).map((incomeType) => ({
      effectiveYm: '2026-01',
      incomeType,
      split: {
        savings: 100,
        checking: 0,
        reinvest_weekly: 0,
        reinvest_monthly: 0,
        reinvest_quarterly: 0,
      },
    })),
    carryIn: {
      savings: 1_000,
      checking: 0,
      reinvest_weekly: 0,
      reinvest_monthly: 0,
      reinvest_quarterly: 0,
    },
    moves: [],
  };

  it('has five week cards, the fifth being this one', () => {
    const cards = moveWeekCards(january);

    expect(cards.map((c) => c.week)).toEqual([1, 2, 3, 4, 5]);
    expect(cards[4]).toMatchObject({ isCurrent: true, range: 'Jan 25 – 31' });
    expect(weeksDoneText(cards)).toBe('0 of 5 weeks done');
    expect(moveWeekCards({ ...january, ym: '2026-12' })).toHaveLength(4);
  });

  it('carries out what is left after week 5', () => {
    const cards = moveWeekCards({
      ...january,
      moves: [{ week: 5, bucket: 'savings', movedCents: 400 }],
    });

    expect(cards[4]?.moves.buckets.savings).toMatchObject({ movedCents: 400, carryOutCents: 600 });
  });
});

describe('P4-09 where the forecast’s month ends', () => {
  it('is the last day of the month’s last week, plus 2 weeks', () => {
    expect(forecastEnd('2026-12-07')).toBe('2027-01-10');
    expect(forecastEnd('2026-11-18')).toBe('2026-12-13');
    // Dec 29 is in January, which ends on Jan 31.
    expect(forecastEnd('2026-12-29')).toBe('2027-02-14');
  });
});

describe('P4-09 review findings', () => {
  it('lists one-time income dated Nov 30 under December', () => {
    const items = [{ id: '1', date: '2026-11-30', amountCents: 100 }];

    expect(otherIncomeForMonth(items, '2026-12')).toHaveLength(1);
    expect(otherIncomeForMonth(items, '2026-11')).toHaveLength(0);
  });

  it('keeps a recurring bill due on the 28th due today on Dec 28', () => {
    expect(nextDueDate({ dueDay: 28, startYm: '2026-01' }, '2026-12-28')).toBe('2026-12-28');
  });

  it('says a card balance due Nov 30 landed in November, its calendar month', () => {
    expect(quickAddMonth('card', '2026-11-30')).toBe('2026-11');
    expect(quickAddMonth('bill', '2026-11-30')).toBe('2026-12');
    expect(quickAddLandedText('card', 'Visa', '2026-11-30')).toBe(
      'Saved Visa to Bills & cash flow, week 4 of November 2026.',
    );
    expect(quickAddPreviewText('card', '2026-11-30')).toContain('Week 4 (Mon, Nov 30)');
  });

  it('names the calendar month of the cards missing from the forecast', () => {
    expect(forecastNote(['Gas'], '2026-11-30', true)).toContain('Gas has no November balance yet');
    expect(forecastNote([], '2026-11-30', true)).toContain('Card payments in December');
  });

  it('rolls a twice-a-month payday into the week-made month it is paid in', () => {
    // Jan 31, 2027 is a Sunday: paid Mon Feb 1, the first day of February's weeks.
    const late: PaySchedule = { frequency: 'semimonthly', days: [15, 31] };
    const days = (ym: string) => paydaysForMonth(late, ym).map(String);

    expect(days('2027-01')).toEqual(['2026-12-31', '2027-01-15']);
    expect(days('2027-02')).toEqual(['2027-02-01', '2027-02-15']);
  });
});
