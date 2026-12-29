import { describe, expect, it } from 'vitest';
import { weekRangeText } from './dates';
import type { DividendItem } from './dividends';
import type { HoldingItem, HoldingPayFrequency } from './holdings';
import {
  buyBackPreviewText,
  defaultGridWeek,
  hasInvestmentData,
  newPaymentDate,
  newThisWeekText,
  priceGroups,
  incomeMonth,
  monthChangeText,
  moveSuggestion,
  moveWeekCards,
  movesCard,
  optionsMonth,
  paidThisMonthText,
  allPayingTickers,
  payingTickers,
  splitCaption,
  tickerPayments,
  weeksDoneText,
  type IncomeData,
} from './incomePage';
import type { MoneyMoveItem } from './moneyMoves';
import type { OptionTradeItem } from './options';
import { BUCKETS, SPLIT_PRESETS, type BucketAmounts, type SplitSettingItem } from './splits';

const amounts = (
  savings: number,
  checking: number,
  reinvest_weekly: number,
  reinvest_monthly: number,
  reinvest_quarterly = 0,
): BucketAmounts => ({ savings, checking, reinvest_weekly, reinvest_monthly, reinvest_quarterly });

const balanced = (SPLIT_PRESETS[0] as (typeof SPLIT_PRESETS)[number]).splits;
const settings: SplitSettingItem[] = (['options', 'weekly', 'monthly'] as const).map(
  (incomeType) => ({ effectiveYm: '2026-01', incomeType, split: balanced[incomeType] }),
);

const trade = (id: string, openDate: string, premiumCents: number): OptionTradeItem => ({
  id,
  ticker: 'AMD',
  kind: 'put',
  strikeCents: 22_000,
  expiration: '2026-11-28',
  contracts: 1,
  openDate,
  premiumCents,
  status: 'open',
  closeDate: null,
  closeCostCents: null,
  rolledFromId: null,
});

const paid = (
  ticker: string,
  date: string,
  amountCents: number,
  incomeType: 'weekly' | 'monthly',
): DividendItem => ({ id: `${ticker} ${date}`, ticker, date, amountCents, incomeType });

const holding = (
  ticker: string,
  payFrequency: HoldingPayFrequency,
  priceCents: number,
): HoldingItem => ({
  id: ticker,
  ticker,
  payFrequency,
  sharesMicro: 1_000_000,
  priceCents,
  priceUpdatedOn: '2026-11-15',
});

const holdings = [
  holding('STRC', 'daily', 9_840),
  holding('QDTE', 'weekly', 3_120),
  holding('YMAX', 'weekly', 1_385),
  holding('XDTE', 'weekly', 4_110),
  holding('BTCI', 'monthly', 2_452),
  holding('EGGY', 'monthly', 2_095),
  holding('CONY', 'monthly', 780),
  holding('JEPQ', 'monthly', 5_740),
];

const week = (n: 1 | 2, moved: BucketAmounts): MoneyMoveItem[] =>
  BUCKETS.map((bucket) => ({ week: n, bucket, movedCents: moved[bucket] }));

/** The November seed (spec §10) with weeks 1 and 2 checked off. */
const november: IncomeData = {
  today: '2026-11-18',
  ym: '2026-11',
  status: 'open',
  trades: [trade('a', '2026-11-03', 53_000), trade('b', '2026-11-10', 43_000)],
  payments: [
    paid('QDTE', '2026-11-05', 13_434, 'weekly'),
    paid('QDTE', '2026-11-12', 13_204, 'weekly'),
    paid('STRC', '2026-11-17', 1_235, 'weekly'),
    paid('JEPQ', '2026-11-03', 43_525, 'monthly'),
    paid('CONY', '2026-11-17', 23_920, 'monthly'),
  ],
  holdings,
  settings,
  carryIn: amounts(0, 1_240, 1_875, 4_120),
  moves: [
    ...week(1, amounts(34_256, 23_904, 21_551, 34_213)),
    ...week(2, amounts(17_200, 11_901, 19_009, 8_805)),
  ],
};

const empty: IncomeData = {
  ...november,
  trades: [],
  payments: [],
  carryIn: amounts(0, 0, 0, 0),
  moves: [],
};

describe('P3-09 the sidebar money-moves card', () => {
  it('Sidebar card shows "{done} of 4 done · ${total} ready to move" for the current week', () => {
    expect(movesCard(november)).toEqual({
      kind: 'ready',
      week: 3,
      range: 'Nov 15 – 21',
      doneCount: 0,
      readyCents: 27_714,
    });
  });

  it('counts only what is still to move once a move is checked off', () => {
    const moves: MoneyMoveItem[] = [
      ...november.moves,
      { week: 3, bucket: 'savings', movedCents: 7_176 },
    ];

    expect(movesCard({ ...november, moves })).toMatchObject({ doneCount: 1, readyCents: 20_538 });
  });

  it('never offers less than nothing', () => {
    const moves: MoneyMoveItem[] = [
      ...november.moves,
      { week: 3, bucket: 'savings', movedCents: 99_999 },
    ];

    expect(movesCard({ ...november, moves })).toMatchObject({ readyCents: 0 });
  });

  it('says why there is nothing to show', () => {
    expect(movesCard({ ...november, settings: [] })).toEqual({ kind: 'no-splits' });
    expect(movesCard({ ...november, status: 'not-started' })).toEqual({
      kind: 'not-started',
      month: 'November',
    });
    expect(movesCard(empty)).toEqual({ kind: 'nothing' });
    // A past or future month has no current week.
    expect(movesCard({ ...november, ym: '2026-10' })).toEqual({ kind: 'nothing' });
  });
});

describe('P3-09 week cards', () => {
  it('Current week’s card starts open', () => {
    expect(moveWeekCards(november).map((c) => [c.week, c.isCurrent, c.startsOpen])).toEqual([
      [1, false, false],
      [2, false, false],
      [3, true, true],
      [4, false, false],
    ]);
  });

  it('opens none in another month', () => {
    expect(moveWeekCards({ ...november, ym: '2026-10' }).some((c) => c.startsOpen)).toBe(false);
  });

  it('T4: week 3 available is savings $71.76, checking $50.93, reinvest $14.20 and $140.25', () => {
    const third = moveWeekCards(november)[2];

    expect(BUCKETS.map((bucket) => third?.moves.buckets[bucket].availableCents)).toEqual([
      7_176,
      5_093,
      1_420,
      14_025,
      0, // F-04: nothing for reinvest quarterly
    ]);
    expect(third).toMatchObject({
      range: 'Nov 15 – 21',
      incomeCents: 25_155,
      shown: { options: 0, weekly: 1_235, monthly: 23_920, quarterly: 0 },
      activity: '1 weekly/daily payment · CONY paid',
      state: 'to-do',
    });
  });

  it('describes what came in and where each week stands', () => {
    const cards = moveWeekCards(november);

    expect(cards.map((c) => c.state)).toEqual(['done', 'done', 'to-do', 'upcoming']);
    expect(cards.map((c) => c.activity)).toEqual([
      '1 options trade · 1 weekly/daily payment · JEPQ paid',
      '1 options trade · 1 weekly/daily payment',
      '1 weekly/daily payment · CONY paid',
      'Nothing logged yet',
    ]);
    expect(weeksDoneText(cards)).toBe('2 of 4 weeks done');
  });

  it('counts a buy-back in the week it was paid', () => {
    const closed: OptionTradeItem = {
      ...trade('b', '2026-11-10', 43_000),
      status: 'closed',
      closeDate: '2026-11-18',
      closeCostCents: 9_600,
    };

    expect(moveWeekCards({ ...november, trades: [closed] })[2]?.activity).toBe(
      '1 buy-back · 1 weekly/daily payment · CONY paid',
    );
  });

  it('says a past week with nothing to move has nothing, and a future month is upcoming', () => {
    expect(moveWeekCards(empty).map((c) => c.state)).toEqual([
      'nothing',
      'nothing',
      'nothing',
      'upcoming',
    ]);
    const december = { ...empty, ym: '2026-12', status: 'not-started' as const };
    expect(moveWeekCards(december).every((c) => c.state === 'upcoming')).toBe(true);
  });

  it('has no cards before there are splits', () => {
    expect(moveWeekCards({ ...november, settings: [] })).toEqual([]);
    expect(incomeMonth({ ...november, settings: [] }).moves).toBeUndefined();
  });

  it('writes each week’s dates, to the month’s last day', () => {
    expect(weekRangeText('2026-11', 1)).toBe('Nov 1 – 7');
    expect(weekRangeText('2026-11', 4)).toBe('Nov 22 – 29');
    expect(weekRangeText('2027-02', 4)).toBe('Feb 22 – 28');
  });
});

describe('P3-09 suggestions', () => {
  it('T5: suggests what the weekly reinvest cash buys', () => {
    expect(moveSuggestion('reinvest_weekly', 1_420, holdings)).toEqual({
      text: 'Buy 1 YMAX = $13.85 · $0.35 stays',
      canUse: true,
    });
  });

  it('suggests moving all of savings and checking', () => {
    expect(moveSuggestion('savings', 7_176, holdings)).toEqual({
      text: 'Move all $71.76',
      canUse: true,
    });
  });

  it('has nothing to use without money or a price', () => {
    expect(moveSuggestion('checking', 0, holdings)).toEqual({
      text: 'Nothing to move',
      canUse: false,
    });
    expect(moveSuggestion('reinvest_weekly', -5, holdings)).toEqual({
      text: 'Nothing to move',
      canUse: false,
    });
    expect(moveSuggestion('reinvest_monthly', 1_000, [])).toEqual({
      text: 'Add prices to get suggestions',
      canUse: false,
    });
    expect(moveSuggestion('reinvest_weekly', 100, holdings)).toEqual({
      text: 'Not enough for a share; carries over',
      canUse: false,
    });
  });
});

describe('P3-09 month tiles', () => {
  it('describes a split, leaving out empty buckets', () => {
    expect(splitCaption(balanced.weekly)).toBe('25% checking · 75% reinvest weekly');
    expect(splitCaption(balanced.monthly)).toBe(
      '30% savings · 20% checking · 50% reinvest monthly',
    );
  });

  it('compares the month with the one before', () => {
    const october = (cents: number): IncomeData => ({
      ...november,
      trades: [...november.trades, trade('o', '2026-10-05', cents)],
    });

    // November's total is $1,913.18.
    expect(monthChangeText(october(180_000))).toBe('↑ 6% vs. October');
    expect(monthChangeText(october(200_000))).toBe('↓ 4% vs. October');
    expect(monthChangeText(october(191_318))).toBe('Same as October');
    expect(monthChangeText(november)).toBeNull();
  });
});

describe('P3-09 the options tab', () => {
  const expired: OptionTradeItem = {
    ...trade('x', '2026-11-03', 21_200),
    status: 'expired',
    closeDate: '2026-11-14',
  };
  const closed: OptionTradeItem = {
    ...trade('c', '2026-10-20', 24_600),
    status: 'closed',
    closeDate: '2026-11-18',
    closeCostCents: 9_600,
  };
  const stillOpen = trade('o', '2026-09-01', 10_000);
  const longGone: OptionTradeItem = {
    ...expired,
    id: 'g',
    openDate: '2026-09-01',
    closeDate: '2026-09-20',
  };
  const later = trade('l', '2026-12-01', 5_000);
  const data = { ...november, trades: [later, expired, closed, stillOpen, longGone] };

  it('adds up what was collected and paid this month', () => {
    expect(optionsMonth(data)).toMatchObject({
      collectedCents: 21_200,
      paidCents: 9_600,
      netCents: 11_600,
      openCount: 2,
    });
  });

  it('lists the month’s trades and those still open in it, newest first', () => {
    expect(optionsMonth(data).rows.map((r) => r.trade.id)).toEqual(['x', 'c', 'o']);
  });

  it('says how each one stands', () => {
    const rows = optionsMonth(data).rows;

    expect(rows.map((r) => [r.statusLabel, r.keptCents, r.caption, r.closedOut])).toEqual([
      ['Expired · kept all', 21_200, 'Kept the full premium', true],
      ['Bought to close', 15_000, '$246.00 − $96.00 to close', true],
      ['Open', 10_000, 'Collected · not closed yet', false],
    ]);
  });

  it('labels rolled and assigned trades', () => {
    const rolled: OptionTradeItem = { ...closed, id: 'r', status: 'rolled' };
    const assigned: OptionTradeItem = { ...expired, id: 's', status: 'assigned' };

    expect(
      optionsMonth({ ...november, trades: [rolled, assigned] }).rows.map((r) => [
        r.statusLabel,
        r.caption,
      ]),
    ).toEqual([
      ['Assigned', 'Kept the full premium'],
      ['Rolled', '$246.00 − $96.00 to roll'],
    ]);
  });

  it('previews a buy-back, naming the week it comes off', () => {
    const input = { premiumCents: 24_600, costCents: 9_600, today: '2026-11-18' };

    expect(buyBackPreviewText({ ...input, date: '2026-11-18' })).toBe(
      'Net kept $150.00 ($246.00 − $96.00) · $96.00 comes off this week’s options income',
    );
    expect(buyBackPreviewText({ ...input, date: '2026-11-10' })).toBe(
      'Net kept $150.00 ($246.00 − $96.00) · $96.00 comes off Nov week 2’s options income',
    );
  });
});

describe('P3-09 the dividend tabs', () => {
  it('lists each payer of the tab with its month’s payments, newest first', () => {
    const weekly = tickerPayments(november, 'weekly');

    expect(weekly.map((t) => [t.ticker, t.totalCents])).toEqual([
      ['QDTE', 26_638],
      ['STRC', 1_235],
      ['XDTE', 0],
      ['YMAX', 0],
    ]);
    expect(weekly[0]?.payments.map((p) => p.date)).toEqual(['2026-11-12', '2026-11-05']);
  });

  it('keeps showing payments of a ticker that no longer pays that way', () => {
    const moved = holdings.map((h) =>
      h.ticker === 'CONY' ? { ...h, payFrequency: 'none' as const } : h,
    );

    expect(
      tickerPayments({ ...november, holdings: moved }, 'monthly').map((t) => t.ticker),
    ).toEqual(['BTCI', 'CONY', 'EGGY', 'JEPQ']);
  });

  it('keeps showing payments of a ticker that is no longer held', () => {
    const sold = holdings.filter((h) => h.ticker !== 'CONY');

    expect(
      tickerPayments({ ...november, holdings: sold }, 'monthly').map((t) => [
        t.ticker,
        t.holding?.ticker,
      ]),
    ).toContainEqual(['CONY', undefined]);
  });

  it('counts the monthly payers that have paid', () => {
    expect(paidThisMonthText(tickerPayments(november, 'monthly'))).toBe('2 of 4 paid this month');
  });

  it('starts the daily grid on this week’s Monday, or the shown month’s first', () => {
    expect(defaultGridWeek(november)).toBe('2026-11-16');
    expect(defaultGridWeek({ ym: '2026-11', today: '2026-11-22' })).toBe('2026-11-16');
    expect(defaultGridWeek({ ym: '2026-10', today: '2026-11-18' })).toBe('2026-09-28');
  });
});

describe('P3-09 page helpers', () => {
  it('groups the prices by who buys from them, cheapest first', () => {
    expect(priceGroups(holdings).map((g) => [g.label, g.holdings.map((h) => h.ticker)])).toEqual([
      ['Weekly & daily payers', ['YMAX', 'QDTE', 'XDTE', 'STRC']],
      ['Monthly payers', ['CONY', 'EGGY', 'BTCI', 'JEPQ']],
    ]);
    expect(priceGroups([holding('VOO', 'none', 100)])).toEqual([]);
  });

  it('says what is new in a week', () => {
    expect(newThisWeekText({ options: -100, weekly: 1_235, monthly: 23_920, quarterly: 0 })).toBe(
      'New this week: Options −$1.00 · Weekly $12.35 · Monthly $239.20',
    );
  });

  it('starts a payment today, or on the first of an earlier month', () => {
    expect(newPaymentDate({ ym: '2026-11', today: '2026-11-18' })).toBe('2026-11-18');
    expect(newPaymentDate({ ym: '2026-12', today: '2026-11-18' })).toBe('2026-11-18');
    expect(newPaymentDate({ ym: '2026-10', today: '2026-11-18' })).toBe('2026-10-01');
  });

  it('knows when there is nothing to show yet', () => {
    const bare = { ...empty, holdings: [] };

    expect(hasInvestmentData(bare)).toBe(false);
    expect(hasInvestmentData(empty)).toBe(true);
    expect(hasInvestmentData({ ...bare, trades: november.trades })).toBe(true);
    expect(hasInvestmentData({ ...bare, payments: november.payments })).toBe(true);
    expect(hasInvestmentData({ ...bare, moves: november.moves })).toBe(true);
    expect(hasInvestmentData({ ...bare, carryIn: november.carryIn })).toBe(true);
  });
});

describe('P3-09 wording and order', () => {
  it('counts more than one of a thing', () => {
    const trades = [...november.trades, trade('c', '2026-11-03', 100)];

    expect(moveWeekCards({ ...november, trades })[0]?.activity).toMatch(/^2 options trades · /);
  });

  it('lists equal prices by ticker', () => {
    const tied = [holding('ZZZ', 'weekly', 100), holding('AAA', 'weekly', 100)];

    expect(priceGroups(tied)[0]?.holdings.map((h) => h.ticker)).toEqual(['AAA', 'ZZZ']);
  });
});

describe('P3-09 review findings', () => {
  it('starts the grid inside a month whose 1st is a weekend', () => {
    // Nov 1, 2026 is a Sunday: that Monday to Friday is all October.
    expect(defaultGridWeek({ ym: '2026-11', today: '2026-12-04' })).toBe('2026-11-02');
    // Aug 1, 2026 is a Saturday.
    expect(defaultGridWeek({ ym: '2026-08', today: '2026-11-18' })).toBe('2026-08-03');
  });

  it('offers a new payment only for tickers that pay that way now', () => {
    const changed = holdings.map((h) =>
      h.ticker === 'CONY' ? { ...h, payFrequency: 'weekly' as const } : h,
    );

    expect(payingTickers({ ...november, holdings: changed }, 'monthly')).toEqual([
      'BTCI',
      'EGGY',
      'JEPQ',
    ]);
  });
});

describe('P3-11 the tickers Quick Add can log a dividend for', () => {
  it('lists every ticker that pays, whichever tab it is on, in order', () => {
    const tickers = allPayingTickers(november);

    expect(tickers).toEqual(
      [...payingTickers(november, 'weekly'), ...payingTickers(november, 'monthly')].sort(),
    );
    expect(tickers.length).toBeGreaterThan(1);
    const none = november.holdings.map((h) => ({ ...h, payFrequency: 'none' as const }));
    expect(allPayingTickers({ ...november, holdings: none })).toEqual([]);
  });
});
