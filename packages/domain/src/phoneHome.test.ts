import { describe, expect, it } from 'vitest';
import { dashboardMonth, phoneVerdict, type DashboardMonthView } from './dashboard';
import { needYouText, type DueItem } from './dueSoon';

/** A month with only the figures the card reads; money amounts are cents. */
const month = (over: Partial<DashboardMonthView>): DashboardMonthView => ({
  ...dashboardMonth(
    {
      today: '2026-11-18',
      year: 2026,
      toStart: null,
      months: [
        {
          ym: '2026-11',
          status: 'open',
          bills: [
            { name: 'Everything', estimateCents: 563_957, actualCents: null, kind: 'one_time' },
          ],
          paychecks: [],
          otherIncome: [{ amountCents: 703_138 }],
          cards: [],
          checkingMovedCents: 35_805,
        },
      ],
      trades: [],
      payments: [],
      settings: [],
    },
    '2026-11',
  ),
  ...over,
});

describe('P6-01 phone Home verdict (spec §6.15)', () => {
  it('T8: says November is on track with 76% spent', () => {
    expect(phoneVerdict(month({}))).toEqual({
      label: 'November so far',
      headline: 'On track — 76% of your spending money is spent',
      barPct: 76,
    });
  });

  it.each([
    [85, 'On track — 85% of your spending money is spent'],
    [86, 'Tight — 86% of your spending money is spent'],
    [100, 'Tight — 100% of your spending money is spent'],
    [101, 'Over — 101% of your spending money is spent'],
  ])('words %i%% spent by the month status', (spentPct, headline) => {
    expect(phoneVerdict(month({ spentPct })).headline).toBe(headline);
  });

  it('never fills the bar past full', () => {
    expect(phoneVerdict(month({ spentPct: 140 })).barPct).toBe(100);
  });

  it('has no percent when nothing has come in', () => {
    expect(phoneVerdict(month({ spentPct: null, moneyOutCents: 0 }))).toMatchObject({
      headline: 'Nothing has come in yet',
      barPct: 0,
    });
    expect(phoneVerdict(month({ spentPct: null, moneyOutCents: 100 }))).toMatchObject({
      headline: 'Over — money is going out and none has come in',
      barPct: 100,
    });
  });

  it('shows no figures for a month not started', () => {
    expect(phoneVerdict(month({ status: 'not-started', spentPct: null }))).toEqual({
      label: 'November',
      headline: 'November isn’t started yet',
      barPct: null,
    });
  });
});

describe('P6-01 how many things need you', () => {
  const item = (needsYou: boolean): DueItem => ({
    key: String(Math.PI),
    kind: 'bill',
    date: '2026-11-18',
    overdue: false,
    title: 'Water',
    detail: '',
    amountCents: 6_800,
    needsYou,
    action: null,
  });

  it('counts only what needs the user', () => {
    expect(needYouText([item(true), item(true), item(false)])).toBe('2 need you');
    expect(needYouText([item(true)])).toBe('1 needs you');
    expect(needYouText([item(false)])).toBe('');
  });
});
