import { describe, expect, it } from 'vitest';
import type { DashboardData, DashboardMonth } from './dashboard';
import { caughtUpText, firstMonthChecklist, nothingRecorded, onlyMonth } from './emptyStates';

const month = (n: number, over: Partial<DashboardMonth> = {}): DashboardMonth => ({
  ym: `2026-${String(n).padStart(2, '0')}`,
  status: 'not-started',
  bills: [],
  paychecks: [],
  otherIncome: [],
  cards: [],
  checkingMovedCents: 0,
  ...over,
});

/** A household whose first month, November, has just been set up. */
const year = (november: Partial<DashboardMonth> = {}, over: Partial<DashboardData> = {}) => ({
  today: '2026-11-18',
  year: 2026,
  toStart: null,
  months: Array.from({ length: 12 }, (_, i) =>
    month(
      i + 1,
      i === 10
        ? {
            status: 'open',
            paychecks: [{ expectedCents: 322_500, receivedCents: null }],
            ...november,
          }
        : {},
    ),
  ),
  trades: [],
  payments: [],
  settings: [],
  ...over,
});

type Facts = Parameters<typeof firstMonthChecklist>[0];

const week = (over: Partial<Facts['week']> = {}, holdings = 0): Facts['week'] => ({
  cards: [
    { cardId: 'a', name: 'Gas card', statementDay: null, enteredYms: [] },
    { cardId: 'b', name: 'Store card', statementDay: null, enteredYms: [] },
  ],
  paychecks: [
    { id: 'p2', name: 'Main job', expectedDate: '2026-11-27', expectedCents: 322_500 },
    { id: 'p1', name: 'Main job', expectedDate: '2026-11-20', expectedCents: 322_500 },
  ],
  closedYms: [],
  openLastMonth: null,
  income: {
    today: '2026-11-18',
    ym: '2026-11',
    status: 'open',
    trades: [],
    payments: [],
    holdings: Array.from({ length: holdings }, (_, i) => ({
      id: String(i),
      ticker: 'QDTE',
      payFrequency: 'weekly' as const,
      sharesMicro: 1_000_000,
      priceCents: 100,
      priceUpdatedOn: null,
    })),
    settings: [],
    carryIn: {
      savings: 0,
      checking: 0,
      reinvest_weekly: 0,
      reinvest_monthly: 0,
      reinvest_quarterly: 0,
    },
    moves: [],
  },
  ...over,
});

/** Setup finished, with Investments skipped. */
const setUp = { 1: 'done', 7: 'skipped', 9: 'done' } as const;

const checklist = (facts: Partial<Facts> = {}) =>
  firstMonthChecklist({ progress: setUp, data: year(), week: week(), ...facts });
const done = (facts: Partial<Facts> = {}) =>
  checklist(facts)
    ?.items.filter((item) => item.done)
    .map((item) => item.id);

describe('P6-06 "Your first month" checklist (spec §6.14)', () => {
  it('lists the five first actions, with setup done', () => {
    const list = checklist();

    expect(list?.doneText).toBe('1 of 5 done');
    expect(list?.items.map((item) => [item.title, item.linkLabel, item.to])).toEqual([
      ['Finish setup', 'Review →', 'setup'],
      ['Mark your Nov 20 paycheck received', 'Paychecks →', 'paychecks'],
      ['Log this week’s investment income', 'Log income →', 'investment-income'],
      ['Enter card statement balances', 'Enter balances →', 'bills'],
      ['Add your holdings', 'Add holdings →', 'accounts'],
    ]);
    expect(list?.items.map((item) => item.detail)).toEqual([
      'Done — accounts, bills, paychecks, categories and splits',
      'Paychecks show as expected until you confirm the real amount',
      'Options premiums and any dividends',
      '2 cards set up · enter each balance when its statement arrives',
      'You skipped Investments in setup — reinvest suggestions need them',
    ]);
  });

  it('Checklist items tick off as each first action happens', () => {
    expect(done({ progress: {} })).toEqual([]);
    expect(done()).toEqual(['setup']);
    const paid = year({ paychecks: [{ expectedCents: 322_500, receivedCents: 322_500 }] });
    expect(done({ data: paid })).toEqual(['setup', 'paycheck']);
    const payment = {
      id: 'd',
      ticker: 'QDTE',
      date: '2026-11-17',
      amountCents: 100,
      incomeType: 'weekly' as const,
    };
    expect(done({ data: year({}, { payments: [payment] }) })).toEqual(['setup', 'income']);
    const trade = {
      id: 't',
      ticker: 'AMD',
      kind: 'put' as const,
      strikeCents: 100,
      expiration: '2026-11-28',
      contracts: 1,
      openDate: '2026-11-17',
      premiumCents: 100,
      status: 'open' as const,
      closeDate: null,
      closeCostCents: null,
      rolledFromId: null,
    };
    expect(done({ data: year({}, { trades: [trade] }) })).toEqual(['setup', 'income']);
    const entered = week({
      cards: [{ cardId: 'a', name: 'Gas card', statementDay: null, enteredYms: ['2026-11'] }],
    });
    expect(done({ week: entered })).toEqual(['setup', 'cards']);
    expect(done({ week: week({}, 1) })).toEqual(['setup', 'holdings']);
  });

  it('asks to finish setup while it is unfinished', () => {
    const setup = checklist({ progress: {} })?.items[0];

    expect(setup).toMatchObject({
      detail: 'Pick up where you left off',
      linkLabel: 'Finish →',
      done: false,
    });
  });

  it('names no date when no paycheck is expected', () => {
    expect(checklist({ week: week({ paychecks: [] }) })?.items[1]?.title).toBe(
      'Mark your first paycheck received',
    );
  });

  it('leaves out cards when there are none, and holdings unless Investments was skipped', () => {
    const list = checklist({ progress: { 7: 'done', 9: 'done' }, week: week({ cards: [] }) });

    expect(list?.items.map((item) => item.id)).toEqual(['setup', 'paycheck', 'income']);
    expect(list?.doneText).toBe('1 of 3 done');
    expect(checklist({ week: week({ cards: week().cards.slice(0, 1) }) })?.items[3]?.detail).toBe(
      '1 card set up · enter each balance when its statement arrives',
    );
  });

  it('goes once everything is done', () => {
    const data = year(
      { paychecks: [{ expectedCents: 322_500, receivedCents: 322_500 }] },
      {
        payments: [
          { id: 'd', ticker: 'QDTE', date: '2026-11-17', amountCents: 1, incomeType: 'weekly' },
        ],
      },
    );

    expect(checklist({ progress: { 9: 'done' }, data, week: week({ cards: [] }) })).toBeNull();
  });

  it('is only for the first month', () => {
    const closed = year({}, {});
    closed.months[9] = month(10, { status: 'closed' });
    expect(checklist({ data: closed })).toBeNull();
    const two = year();
    two.months[11] = month(12, { status: 'open' });
    expect(checklist({ data: two })).toBeNull();
    expect(checklist({ week: week({ closedYms: ['2025-12'] }) })).toBeNull();
    expect(checklist({ week: week({ openLastMonth: '2026-10' }) })).toBeNull();
    expect(checklist({ data: year({}, { year: 2027 }) })).toBeNull();
  });

  it('is there before any month is started, to finish setup', () => {
    const none = year();
    none.months[10] = month(11);

    expect(checklist({ data: none, progress: {} })?.items[0]?.done).toBe(false);
  });
});

const empty = (data: DashboardData) => nothingRecorded(data, week());

describe('P6-06 whether the dashboard has anything to show yet', () => {
  it.each([
    ['a month wrapped up last year', { closedYms: ['2025-12'] }],
    ['last month still open', { openLastMonth: '2026-10' }],
  ])('is never the first-time screen for a household with %s', (_, history) => {
    expect(nothingRecorded(year(), week(history))).toBeNull();
  });

  it.each([
    ['a one-time bill', [{ name: 'Vet', estimateCents: 1, actualCents: null, kind: 'one_time' }]],
    ['a bill paid', [{ name: 'Water', estimateCents: 1, actualCents: 1, kind: 'recurring' }]],
  ] as const)('is not empty with %s', (_, bills) => {
    expect(empty(year({ bills: [...bills] }))).toBeNull();
  });

  it('is still empty with the recurring bills the month started with', () => {
    const bills = [
      { name: 'Water', estimateCents: 1, actualCents: null, kind: 'recurring' as const },
    ];

    expect(empty(year({ bills }))).toEqual({ month: 'November' });
  });

  it('names the month while nothing has been recorded in it', () => {
    expect(empty(year())).toEqual({ month: 'November' });
  });

  it.each([
    ['a paycheck received', { paychecks: [{ expectedCents: 1, receivedCents: 1 }] }],
    ['other income', { otherIncome: [{ amountCents: 1 }] }],
    ['money moved to checking', { checkingMovedCents: 1 }],
    ['a card balance', { cards: [{ cardId: 'a', name: 'Gas card', plannedPaymentCents: 0 }] }],
    ['a closed month', { status: 'closed' as const }],
  ])('is not empty with %s', (_, november) => {
    expect(empty(year(november))).toBeNull();
  });

  it('is empty with a card whose balance is not entered', () => {
    const cards = [{ cardId: 'a', name: 'Gas card', plannedPaymentCents: null }];

    expect(empty(year({ cards }))).toEqual({ month: 'November' });
  });

  it('is not the empty state with no month started, or with investment income', () => {
    expect(empty(year({ status: 'not-started' }))).toBeNull();
    const payments = [
      { id: 'd', ticker: 'Q', date: '2026-11-17', amountCents: 1, incomeType: 'weekly' as const },
    ];
    expect(empty(year({}, { payments }))).toBeNull();
    expect(empty(year({}, { trades: [{} as never] }))).toBeNull();
  });
});

describe('P6-06 "You’re all caught up"', () => {
  it('says how far ahead it looked', () => {
    expect(caughtUpText('2026-11-18')).toBe(
      'Nothing due, expected or waiting to be moved through Wed, Nov 25.',
    );
  });
});

describe('P6-06 money in vs. money out waits only in the household’s first month', () => {
  it('knows the one month a new household has', () => {
    expect(onlyMonth(year(), week())?.ym).toBe('2026-11');
  });

  it('is not the first month with history, a second month or another year', () => {
    expect(onlyMonth(year(), week({ closedYms: ['2025-12'] }))).toBeNull();
    const two = year();
    two.months[11] = month(12, { status: 'open' });
    expect(onlyMonth(two, week())).toBeNull();
    expect(onlyMonth(year({}, { year: 2025 }), week())).toBeNull();
    const none = year({ status: 'not-started' });
    expect(onlyMonth(none, week())).toBeNull();
  });
});

describe('P6-06 one is enough', () => {
  it('ticks cards off with one balance of two entered', () => {
    const cards = week().cards.map((card, i) => ({
      ...card,
      enteredYms: i === 0 ? ['2026-11'] : [],
    }));

    expect(done({ week: week({ cards }) })).toEqual(['setup', 'cards']);
  });

  it('counts one paycheck received of two as something recorded', () => {
    const paychecks = [
      { expectedCents: 1, receivedCents: 1 },
      { expectedCents: 1, receivedCents: null },
    ];

    expect(nothingRecorded(year({ paychecks }), week())).toBeNull();
  });
});
