import { describe, expect, it } from 'vitest';
import {
  defaultLogDay,
  logSplitPreview,
  logWeek,
  logWeekStart,
  recentOptionTickers,
  sameAsChoices,
} from './logIncome';
import type { OptionTradeItem } from './options';
import type { SplitSettingItem } from './splits';

const today = '2026-11-18';
const payments = [
  { ticker: 'STRC', date: '2026-11-16', amountCents: 410 },
  { ticker: 'STRC', date: '2026-11-17', amountCents: 416 },
  { ticker: 'QDTE', date: '2026-11-18', amountCents: 13_000 },
];
const week = () => logWeek(payments, 'STRC', '2026-11-16', today);

describe('P6-03 the phone’s Monday–Friday grid', () => {
  it('shows each day, what is logged on it and what has not arrived', () => {
    expect(week().days).toEqual([
      { date: '2026-11-16', weekday: 'Mon', label: 'Mon 16', amountCents: 410, future: false },
      { date: '2026-11-17', weekday: 'Tue', label: 'Tue 17', amountCents: 416, future: false },
      { date: '2026-11-18', weekday: 'Wed', label: 'Wed 18', amountCents: null, future: false },
      { date: '2026-11-19', weekday: 'Thu', label: 'Thu 19', amountCents: null, future: true },
      { date: '2026-11-20', weekday: 'Fri', label: 'Fri 20', amountCents: null, future: true },
    ]);
    expect(week().soFarCents).toBe(826);
  });

  it('starts on today, or on Friday once the week is over', () => {
    expect(defaultLogDay('2026-11-16', today)).toBe('2026-11-18');
    expect(defaultLogDay('2026-11-09', today)).toBe('2026-11-13');
    expect(defaultLogDay('2026-11-16', '2026-11-22')).toBe('2026-11-20');
  });

  it('opens on this week, an earlier month’s first week, and never a week still to come', () => {
    expect(logWeekStart({ ym: '2026-11', today })).toBe('2026-11-16');
    expect(logWeekStart({ ym: '2026-10', today })).toBe('2026-09-28');
    expect(logWeekStart({ ym: '2026-12', today })).toBe('2026-11-16');
  });

  it('offers the other days’ amounts, latest first, at most two', () => {
    expect(sameAsChoices(week().days, '2026-11-18')).toEqual([
      { weekday: 'Tue', amountCents: 416 },
      { weekday: 'Mon', amountCents: 410 },
    ]);
    expect(sameAsChoices(week().days, '2026-11-17')).toEqual([
      { weekday: 'Mon', amountCents: 410 },
    ]);
    const full = week().days.map((day) => ({ ...day, amountCents: 100 }));
    expect(sameAsChoices(full, '2026-11-20').map((c) => c.weekday)).toEqual(['Thu', 'Wed']);
  });
});

describe('P6-03 options ticker chips', () => {
  const trade = (ticker: string, openDate: string) => ({ ticker, openDate }) as OptionTradeItem;

  it('are the tickers traded lately, newest first, four at most', () => {
    const trades = [
      trade('SPY', '2026-09-01'),
      trade('AMD', '2026-11-10'),
      trade('NVDA', '2026-11-03'),
      trade('AMD', '2026-10-01'),
      trade('TSLA', '2026-10-20'),
      trade('PLTR', '2026-10-27'),
    ];

    expect(recentOptionTickers(trades)).toEqual(['AMD', 'NVDA', 'PLTR', 'TSLA']);
    expect(recentOptionTickers([])).toEqual([]);
  });
});

describe('P6-03 live split preview', () => {
  const setting = (effectiveYm: string, savings: number, checking: number): SplitSettingItem => ({
    effectiveYm,
    incomeType: 'weekly',
    split: {
      savings,
      checking,
      reinvest_weekly: 100 - savings - checking,
      reinvest_monthly: 0,
      reinvest_quarterly: 0,
    },
  });
  const settings = [setting('2026-01', 0, 25), setting('2026-12', 50, 50)];
  const preview = (date: string, amountCents = 416) =>
    logSplitPreview({ settings, date, incomeType: 'weekly', amountCents });

  it('uses splitsFor for the entry’s month', () => {
    expect(preview('2026-11-18')).toEqual({
      title: 'How it splits · Weekly & daily split',
      rows: [
        { bucket: 'checking', label: 'Checking 25%', amountCents: 104 },
        { bucket: 'reinvest_weekly', label: 'Reinvest · weekly 75%', amountCents: 312 },
      ],
    });
    expect(preview('2026-12-09')?.rows.map((r) => r.label)).toEqual([
      'Savings 50%',
      'Checking 50%',
    ]);
  });

  it('takes the month from the date’s week, not from the date (ADR 0018)', () => {
    // Monday Nov 30, 2026 is in December's first week.
    expect(preview('2026-11-30')?.rows.map((r) => r.label)).toEqual([
      'Savings 50%',
      'Checking 50%',
    ]);
  });

  it('shows zeros before an amount is typed, and nothing before the first splits', () => {
    expect(preview('2026-11-18', 0)?.rows.map((r) => r.amountCents)).toEqual([0, 0]);
    expect(preview('2025-06-04')).toBeUndefined();
  });

  it('names the options and monthly splits', () => {
    const all = (['options', 'monthly'] as const).map((incomeType) => ({
      effectiveYm: '2026-01',
      incomeType,
      split: {
        savings: 0,
        checking: 0,
        reinvest_weekly: 0,
        reinvest_monthly: 100,
        reinvest_quarterly: 0,
      },
    }));
    const title = (incomeType: 'options' | 'monthly') =>
      logSplitPreview({ settings: all, date: today, incomeType, amountCents: 100 });

    expect(title('options')?.title).toBe('How it splits · Options split');
    expect(title('monthly')?.title).toBe('How it splits · Monthly split');
    expect(title('monthly')?.rows[0]?.label).toBe('Reinvest · monthly 100%');
  });
});
