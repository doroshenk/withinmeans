import { describe, expect, it } from 'vitest';
import { dueSoon, dueWhenText, weekSummaryText, type HouseholdWeek } from './dueSoon';
import type { IncomeData } from './incomePage';

const TODAY = '2026-11-18';

const income: IncomeData = {
  today: TODAY,
  ym: '2026-11',
  status: 'open',
  trades: [],
  payments: [],
  holdings: [],
  settings: (['options', 'weekly', 'monthly'] as const).map((incomeType) => ({
    effectiveYm: '2026-01',
    incomeType,
    split: {
      savings: 25,
      checking: 25,
      reinvest_weekly: 25,
      reinvest_monthly: 25,
      reinvest_quarterly: 0,
    },
  })),
  carryIn: {
    savings: 0,
    checking: 0,
    reinvest_weekly: 0,
    reinvest_monthly: 0,
    reinvest_quarterly: 0,
  },
  moves: [],
};

const quiet: HouseholdWeek = {
  bills: [],
  cardPayments: [],
  cards: [],
  openLastMonth: null,
  closedYms: [],
  paychecks: [],
  income,
  balances: [],
  forecast: null,
};

type Bill = HouseholdWeek['bills'][number];

const bill = (name: string, dueDate: string, more: Partial<Bill> = {}): Bill => ({
  id: `bill-${name}`,
  name,
  dueDate,
  amountCents: 6_800,
  kind: 'recurring',
  autopay: false,
  ...more,
});

const paycheck = (expectedDate: string, id: string | null = 'p1') => ({
  id,
  name: 'Main job',
  expectedDate,
  expectedCents: 322_500,
});

const items = (more: Partial<HouseholdWeek>, today = TODAY) =>
  dueSoon({ ...quiet, ...more }, today);
const titles = (more: Partial<HouseholdWeek>, today = TODAY) =>
  items(more, today).map((i) => i.title);

describe('P4-05 bills (spec §5.13)', () => {
  it('lists the bills due in the next 7 days, today and the 7th day included', () => {
    expect(
      titles({
        bills: [
          bill('Eighth day', '2026-11-26'),
          bill('Seventh day', '2026-11-25'),
          bill('Today', '2026-11-18'),
        ],
      }),
    ).toEqual(['Today', 'Seventh day']);
  });

  it('asks you to mark one you pay yourself', () => {
    expect(items({ bills: [bill('Water', TODAY)] })).toEqual([
      {
        key: 'bill-bill-Water',
        kind: 'bill',
        date: TODAY,
        overdue: false,
        title: 'Water',
        detail: 'Recurring bill · you pay this one',
        amountCents: 6_800,
        needsYou: true,
        action: { type: 'pay-bill', id: 'bill-Water' },
      },
    ]);
  });

  it('only gives a heads-up for autopay', () => {
    const [item] = items({ bills: [bill('Streaming', '2026-11-20', { autopay: true })] });

    expect(item).toMatchObject({
      detail: 'Autopay · just a heads-up',
      needsYou: false,
      action: null,
    });
  });

  it('keeps an unpaid overdue bill, autopay or not, first in the list', () => {
    const list = items({
      bills: [
        bill('Today', TODAY),
        bill('Late', '2026-11-16', { autopay: true, kind: 'one_time' }),
      ],
    });

    expect(list[0]).toMatchObject({
      title: 'Late',
      overdue: true,
      detail: 'One-time bill · was due Nov 16',
      needsYou: true,
      action: { type: 'pay-bill', id: 'bill-Late' },
    });
  });

  it('sends one from a month not started to Bills, as there is nothing to mark yet', () => {
    const [item] = items({ bills: [bill('Mortgage', '2026-11-20', { id: null })] });

    expect(item).toMatchObject({ action: { type: 'open', to: 'bills' } });
  });
});

describe('P4-05 card payments and missing statements', () => {
  const payment = (dueDate: string, plannedCents = 50_000) => ({
    cardId: 'c1',
    ym: '2026-11',
    name: 'Cash-back card',
    dueDate,
    plannedCents,
    statementCents: 50_000,
  });

  it('shows a planned payment due within 7 days, with the amount to mark paid', () => {
    expect(items({ cardPayments: [payment('2026-11-22')] })).toMatchObject([
      {
        title: 'Cash-back card payment',
        detail: 'Paying in full from checking',
        amountCents: 50_000,
        action: { type: 'pay-card', cardId: 'c1', ym: '2026-11', paidCents: 50_000 },
      },
    ]);
    expect(items({ cardPayments: [payment('2026-11-22', 20_000)] })[0]?.detail).toBe(
      'Paying part of the balance from checking',
    );
    expect(items({ cardPayments: [payment('2026-11-26')] })).toEqual([]);
    expect(items({ cardPayments: [payment('2026-11-22', 0)] })).toEqual([]);
    expect(items({ cardPayments: [payment('2026-11-10')] })[0]).toMatchObject({
      overdue: true,
      detail: 'Was due Nov 10',
    });
  });

  const card = (statementDay: number | null, enteredYms: string[] = []) => ({
    cardId: 'gas',
    name: 'Gas card',
    statementDay,
    enteredYms,
  });

  it('shows a card as missing 3 days past its usual statement date with no statement', () => {
    expect(items({ cards: [card(15)] })).toMatchObject([
      {
        kind: 'statement',
        title: 'Gas card statement',
        detail: 'Usually arrives by the 18th · no balance entered',
        date: null,
        overdue: true,
        amountCents: null,
        action: { type: 'enter-balance', to: 'bills' },
      },
    ]);
    expect(items({ cards: [card(16)] })).toEqual([]);
    expect(items({ cards: [card(15, ['2026-11'])] })).toEqual([]);
  });

  it('takes the 14th for a card with no statement day', () => {
    expect(items({ cards: [card(null)] }, '2026-11-17')[0]?.detail).toBe(
      'Usually arrives by the 17th · no balance entered',
    );
    expect(items({ cards: [card(null)] }, '2026-11-16')).toEqual([]);
  });

  it('follows a late statement day into the next month, for a month still open', () => {
    const late = { cards: [card(30)], openLastMonth: '2026-11' };

    expect(items(late, '2026-12-03')[0]?.detail).toBe(
      'No November balance entered · switch to November on Bills',
    );
    expect(items({ ...late, openLastMonth: null }, '2026-12-03')).toEqual([]);
    expect(items(late, '2026-12-02')).toEqual([]);
    expect(items({ ...late, cards: [card(30, ['2026-11'])] }, '2026-12-03')).toEqual([]);
  });

  it('uses the last day of a month shorter than the statement day', () => {
    // February 2027 has 28 days, so day 31 is the 28th and the flag is Mar 3.
    expect(items({ cards: [card(31)], openLastMonth: '2027-02' }, '2027-03-03')).toHaveLength(1);
  });
});

describe('P4-05 paychecks', () => {
  it('shows one coming within 7 days, to mark when it lands', () => {
    expect(items({ paychecks: [paycheck('2026-11-20')] })).toMatchObject([
      {
        title: 'Paycheck · Main job',
        detail: 'Expected · mark it when it lands',
        amountCents: 322_500,
        action: { type: 'receive', id: 'p1', expectedCents: 322_500 },
      },
    ]);
    expect(items({ paychecks: [paycheck('2026-11-26')] })).toEqual([]);
  });

  it('is overdue from the day after its expected date', () => {
    expect(items({ paychecks: [paycheck('2026-11-17')] })[0]).toMatchObject({
      overdue: true,
      detail: 'Expected Nov 17 · not marked received',
    });
    expect(items({ paychecks: [paycheck(TODAY)] })[0]?.overdue).toBe(false);
  });

  it('opens Bills for one in a month not started', () => {
    expect(items({ paychecks: [paycheck('2026-11-20', null)] })[0]?.action).toEqual({
      type: 'open',
      to: 'bills',
    });
  });
});

describe('P4-05 money moves and options', () => {
  const withMoney = { ...income, carryIn: { ...income.carryIn, savings: 7_176, checking: 5_093 } };

  it('shows this week’s money moves while there is money to move', () => {
    expect(items({ income: withMoney })).toMatchObject([
      {
        title: 'Week 3 money moves',
        detail: '0 of 5 done', // F-04: five buckets (was 4)
        date: TODAY,
        amountCents: 12_269,
        // F-02: moves open on Weekly allocation (was Investment income).
        action: { type: 'open', to: 'weekly-allocation' },
      },
    ]);
    const done = {
      ...withMoney,
      moves: [
        { week: 3 as const, bucket: 'savings' as const, movedCents: 7_176 },
        { week: 3 as const, bucket: 'checking' as const, movedCents: 5_093 },
      ],
    };
    expect(items({ income: done })).toEqual([]);
    expect(items({ income })).toEqual([]);
    expect(items({ income: { ...withMoney, status: 'not-started' } })).toEqual([]);
  });

  const trade = (expiration: string, status: 'open' | 'expired' = 'open') => ({
    id: `t-${expiration}`,
    ticker: 'AMD',
    kind: 'put' as const,
    strikeCents: 12_000,
    contracts: 1,
    premiumCents: 24_600,
    openDate: '2026-11-10',
    expiration,
    status,
    closeDate: null,
    closeCostCents: null,
    rolledFromId: null,
  });

  it('shows an open trade expiring within 7 days', () => {
    // A premium is also money to move, so look at the option items alone.
    const options = (trades: ReturnType<typeof trade>[]) =>
      items({ income: { ...income, trades } }).filter((i) => i.kind === 'option');
    const list = options([trade('2026-11-20'), trade('2026-11-26')]);

    expect(list).toMatchObject([
      {
        kind: 'option',
        title: 'AMD put expires',
        detail: '$120.00 strike',
        date: '2026-11-20',
        action: { type: 'open', to: 'investment-income' },
      },
    ]);
    expect(options([trade('2026-11-20', 'expired')])).toEqual([]);
    expect(options([trade('2026-11-13')])[0]).toMatchObject({
      overdue: true,
      detail: '$120.00 strike · expired Nov 13, still open',
    });
  });
});

describe('P4-05 the cushion and stale balances', () => {
  const forecast = {
    today: TODAY,
    balanceCents: 114_012,
    cushionCents: 100_000,
    bills: [
      {
        name: 'Mortgage',
        dueDate: '2026-12-01',
        amountCents: 185_000,
        kind: 'recurring' as const,
        autopay: true,
      },
    ],
    cards: [],
    deposits: [],
    move: null,
    missingCards: [],
    nextCardsMissing: false,
  };

  it('warns when checking drops below the cushion within 2 weeks', () => {
    expect(items({ forecast })).toMatchObject([
      {
        kind: 'cushion',
        title: 'Checking below your cushion',
        detail: '−$709.88 on Tue, Dec 1',
        date: '2026-12-01',
        action: { type: 'open', to: 'accounts' },
      },
    ]);
    // Dec 1 is 13 days from Nov 18; from Nov 16 it is more than 2 weeks away.
    expect(items({ forecast: { ...forecast, today: '2026-11-16' } }, '2026-11-16')).toEqual([]);
    expect(items({ forecast: { ...forecast, balanceCents: null } })).toEqual([]);
    expect(items({ forecast: { ...forecast, cushionCents: 200_000 } })[0]?.detail).toBe(
      '$1,140.12 today',
    );
  });

  const balance = (name: string, balanceDate: string | null, type = 'checking' as const) => ({
    name,
    type,
    balanceDate,
  });

  it('shows "Balances out of date" for checking or savings older than 7 days', () => {
    expect(
      items({
        balances: [
          balance('Everyday checking', '2026-11-10'),
          { name: 'Savings', type: 'savings', balanceDate: null },
          { name: 'Cash', type: 'cash', balanceDate: '2026-01-01' },
        ],
      }),
    ).toMatchObject([
      {
        title: 'Balances out of date',
        detail: 'Everyday checking and Savings · more than 7 days old',
        date: null,
        action: { type: 'enter-balance', to: 'accounts' },
      },
    ]);
    expect(items({ balances: [balance('Everyday checking', '2026-11-11')] })).toEqual([]);
  });
});

describe('P4-05 the list as a whole', () => {
  it('orders by day, with what is missing at the end', () => {
    expect(
      titles({
        bills: [bill('CD', '2026-11-20', { autopay: true }), bill('Water', TODAY)],
        paychecks: [paycheck('2026-11-20')],
        cards: [{ cardId: 'gas', name: 'Gas card', statementDay: null, enteredYms: [] }],
        income: { ...income, carryIn: { ...income.carryIn, savings: 100 } },
      }),
    ).toEqual(['Water', 'Week 3 money moves', 'Paycheck · Main job', 'CD', 'Gas card statement']);
  });

  it('keeps a missing statement ahead of stale balances', () => {
    expect(
      titles({
        balances: [{ name: 'Checking', type: 'checking', balanceDate: null }],
        cards: [{ cardId: 'gas', name: 'Gas card', statementDay: null, enteredYms: [] }],
      }),
    ).toEqual(['Gas card statement', 'Balances out of date']);
  });

  it('has no money moves without splits, or for a month other than this one', () => {
    const money = { ...income, carryIn: { ...income.carryIn, savings: 100 } };

    expect(items({ income: { ...money, settings: [] } })).toEqual([]);
    expect(items({ income: { ...money, ym: '2026-10' } })).toEqual([]);
  });

  it('includes the 7th day for payments, paychecks and options, each needing you', () => {
    const list = items({
      paychecks: [paycheck('2026-11-25')],
      cardPayments: [
        {
          cardId: 'c1',
          ym: '2026-11',
          name: 'Travel card',
          dueDate: '2026-11-25',
          plannedCents: 100,
          statementCents: 100,
        },
      ],
      income: {
        ...income,
        trades: [
          {
            id: 't1',
            ticker: 'AMD',
            kind: 'call',
            strikeCents: 12_000,
            contracts: 1,
            premiumCents: 0,
            openDate: '2026-11-10',
            expiration: '2026-11-25',
            status: 'open',
            closeDate: null,
            closeCostCents: null,
            rolledFromId: null,
          },
        ],
      },
    });

    expect(list.map((i) => [i.key, i.kind, i.overdue, i.needsYou])).toEqual([
      ['paycheck-p1', 'paycheck', false, true],
      ['card-c1-2026-11', 'card', false, true],
      ['option-t1', 'option', false, true],
    ]);
  });

  it('is empty when nothing is due', () => {
    expect(items({})).toEqual([]);
  });

  it('says when each thing is', () => {
    const [late, today, friday] = items({
      bills: [bill('Late', '2026-11-16'), bill('Today', TODAY), bill('Friday', '2026-11-20')],
    });
    const [missing] = items({
      cards: [{ cardId: 'g', name: 'Gas', statementDay: null, enteredYms: [] }],
    });
    const when = (item: typeof late) => item && dueWhenText(item, TODAY);

    expect([late, today, friday, missing].map(when)).toEqual([
      'Overdue',
      'Today',
      'Fri 20',
      'Overdue',
    ]);
    const [stale] = items({
      balances: [{ name: 'Checking', type: 'checking', balanceDate: null }],
    });
    expect(when(stale)).toBe('');
  });

  it('names the month for a day in another month', () => {
    const [item] = items({ bills: [bill('Mortgage', '2026-12-01')] }, '2026-11-28');

    expect(item && dueWhenText(item, '2026-11-28')).toBe('Dec 1');
  });

  it('says the dates covered and how many things need you', () => {
    const list = items({
      bills: [bill('Water', TODAY), bill('CD', '2026-11-20', { autopay: true })],
    });

    expect(weekSummaryText(list, TODAY)).toBe('Wed, Nov 18 – Wed, Nov 25 · 1 thing needs you');
    expect(weekSummaryText([...list, ...list], TODAY)).toContain('2 things need you');
    expect(weekSummaryText([], TODAY)).toBe('Wed, Nov 18 – Wed, Nov 25');
  });
});

describe('P4-05 review findings', () => {
  const payment = {
    cardId: 'c1',
    ym: '2026-11',
    name: 'Travel card',
    dueDate: '2026-11-18',
    plannedCents: 100,
    statementCents: 100,
  };

  it('only opens a payment from a closed month, which cannot be marked', () => {
    expect(items({ cardPayments: [payment], closedYms: ['2026-11'] })[0]?.action).toEqual({
      type: 'open',
      to: 'bills',
    });
  });

  it('asks for no statement in a closed month', () => {
    const cards = [{ cardId: 'gas', name: 'Gas card', statementDay: null, enteredYms: [] }];

    expect(items({ cards, closedYms: ['2026-11'] })).toEqual([]);
  });

  it('keeps two cards with one nickname apart', () => {
    const card = { name: 'Visa', statementDay: null, enteredYms: [] };
    const keys = items({
      cards: [
        { ...card, cardId: 'a' },
        { ...card, cardId: 'b' },
      ],
    }).map((i) => i.key);

    expect(new Set(keys).size).toBe(2);
  });

  it('starts "Mark received" at today, or at the expected date once past', () => {
    const date = (expected: string) => items({ paychecks: [paycheck(expected)] })[0]?.action;

    expect(date('2026-11-20')).toMatchObject({ receivedDate: TODAY });
    expect(date('2026-11-13')).toMatchObject({ receivedDate: '2026-11-13' });
  });
});
