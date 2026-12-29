import { describe, expect, it } from 'vitest';
import {
  paychecksWaiting,
  QUICK_ADD_PAGES,
  QUICK_ADD_TYPES,
  quickAddDetail,
  quickAddLandedText,
  quickAddPreviewText,
  quickAddSectionName,
} from './quickAdd';

describe('P2-10 Quick Add types (spec §5.14)', () => {
  it('offers all eight, as design/QuickAdd.png names and orders them', () => {
    expect(QUICK_ADD_TYPES).toEqual([
      {
        id: 'bill',
        label: 'Bill',
        hint: 'One-time bill or expense',
        heading: 'Add a bill',
        help: 'For one-time bills. Monthly ones belong on Recurring bills.',
      },
      {
        id: 'income',
        label: 'Other income',
        hint: 'Side work, refund, sale, gift',
        heading: 'Add other income',
        help: 'Money that isn’t a scheduled paycheck.',
      },
      {
        id: 'paycheck',
        label: 'Paycheck received',
        hint: 'Mark an expected paycheck',
        heading: 'Mark a paycheck received',
        help: 'The amount that landed replaces the expected one.',
      },
      {
        id: 'dividend',
        label: 'Dividend',
        hint: 'Daily, weekly, monthly or quarterly payer', // F-04
        heading: 'Add a dividend',
        help: 'One payment from a ticker you hold.',
      },
      {
        id: 'options',
        label: 'Options premium',
        hint: 'A trade you opened',
        heading: 'Log an options trade',
        help: 'The premium counts in the week you opened it.',
      },
      {
        id: 'card',
        label: 'Card balance',
        hint: 'This month’s statement',
        heading: 'Enter a card balance',
        help: 'What you plan to pay counts toward this month’s bills.',
      },
      {
        id: 'account',
        label: 'Account balance',
        hint: 'Checking or savings update',
        heading: 'Update a balance',
        help: 'What the bank app shows now.',
      },
      {
        id: 'trade',
        label: 'Buy or sell shares',
        hint: 'Brokerage holdings',
        heading: 'Record a buy or sell',
        help: 'Changes the shares and the brokerage cash.',
      },
    ]);
  });

  it('knows the page each type lands on', () => {
    expect(QUICK_ADD_PAGES).toEqual({
      bill: { route: 'bills', name: 'Bills & cash flow' },
      income: { route: 'paychecks', name: 'Paychecks & income' },
      paycheck: { route: 'paychecks', name: 'Paychecks & income' },
      card: { route: 'bills', name: 'Bills & cash flow' },
      dividend: { route: 'investment-income', name: 'Investment income' },
      options: { route: 'investment-income', name: 'Investment income' },
      account: { route: 'accounts', name: 'Accounts' },
      trade: { route: 'accounts', name: 'Accounts' },
    });
  });
});

describe('P2-10 where an entry lands', () => {
  it.each([
    ['2026-11-07', 'week 1 of November 2026'],
    ['2026-11-08', 'week 2 of November 2026'],
    ['2026-11-21', 'week 3 of November 2026'],
    ['2026-11-23', 'week 4 of November 2026'],
    ['2027-01-01', 'week 1 of January 2027'],
  ])('Confirmation names the right week and month for %s', (date, where) => {
    expect(quickAddLandedText('bill', 'Dishwasher repair', date)).toBe(
      `Saved Dishwasher repair to Bills & cash flow, ${where}.`,
    );
  });

  it('names each type’s page', () => {
    expect(quickAddLandedText('income', 'Sale', '2026-11-12')).toBe(
      'Saved Sale to Paychecks & income, week 2 of November 2026.',
    );
  });

  it('says where an entry will go while it is typed', () => {
    expect(quickAddPreviewText('bill', '2026-11-23', 'Home')).toBe(
      'Goes to Bills & cash flow · Week 4 (Mon, Nov 23) · Home',
    );
    expect(quickAddPreviewText('income', '2026-11-12')).toBe(
      'Goes to Paychecks & income · Week 2 (Thu, Nov 12)',
    );
  });

  it.each(['', '2026-11-31', 'soon'])('has no preview for the date "%s"', (date) => {
    expect(quickAddPreviewText('bill', date)).toBeNull();
  });

  it('describes an entry in the "Just added" list', () => {
    expect(quickAddDetail('card', '2026-11-27')).toBe('Bills & cash flow · Fri, Nov 27');
  });
});

describe('P2-10 the paychecks waiting to be marked', () => {
  const pay = (id: string | null, expectedDate: string, receivedCents: number | null = null) => ({
    id,
    expectedDate,
    receivedCents,
  });

  it('lists the unmarked paychecks of open months, oldest first', () => {
    const waiting = paychecksWaiting([
      { status: 'open', paychecks: [pay('b', '2026-11-20'), pay('a', '2026-11-06', 100)] },
      { status: 'open', paychecks: [pay('c', '2026-10-23')] },
      { status: 'closed', paychecks: [pay('d', '2026-09-23')] },
      { status: 'not-started', paychecks: [pay(null, '2026-12-04'), pay('e', '2026-12-18')] },
      { status: 'open', paychecks: [pay(null, '2027-01-01')] },
    ]);

    expect(waiting.map((p) => p.id)).toEqual(['c', 'b']);
  });
});

describe('P3-11 where the investment and account entries land', () => {
  it.each([
    ['dividend', 'STRC dividend', 'Investment income'],
    ['options', 'AMD put', 'Investment income'],
    ['account', 'Everyday checking balance', 'Accounts'],
    ['trade', 'CONY buy', 'Accounts'],
  ] as const)('%s names its page, week and month', (type, name, page) => {
    expect(quickAddLandedText(type, name, '2026-11-18')).toBe(
      `Saved ${name} to ${page}, week 3 of November 2026.`,
    );
    expect(quickAddPreviewText(type, '2026-11-18')).toBe(`Goes to ${page} · Week 3 (Wed, Nov 18)`);
  });

  it('names the Investment income tab in "Just added", as design/QuickAdd.png does', () => {
    expect(quickAddDetail('dividend', '2026-11-18', 'weekly')).toBe(
      'Investment income · Weekly & daily · Wed, Nov 18',
    );
    expect(quickAddDetail('dividend', '2026-11-18', 'monthly')).toBe(
      'Investment income · Monthly · Wed, Nov 18',
    );
    expect(quickAddDetail('options', '2026-11-18', 'options')).toBe(
      'Investment income · Options · Wed, Nov 18',
    );
  });
});

describe('P3-11 the tab an entry is on', () => {
  it('is named as a preview ends with it', () => {
    expect(['options', 'weekly', 'monthly'].map((s) => quickAddSectionName(s as 'weekly'))).toEqual(
      ['Options', 'Weekly & daily', 'Monthly'],
    );
  });
});
