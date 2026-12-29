import {
  BUCKETS,
  SPLIT_PRESETS,
  type DividendItem,
  type HoldingItem,
  type HoldingPayFrequency,
  type IncomeData,
  type MoneyMoveItem,
  type OptionTradeItem,
} from '@withinmeans/domain';

const balanced = (SPLIT_PRESETS[0] as (typeof SPLIT_PRESETS)[number]).splits;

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

const checked = (week: 1 | 2, amounts: number[]): MoneyMoveItem[] =>
  BUCKETS.map((bucket, i) => ({ week, bucket, movedCents: amounts[i] ?? 0 }));

/** Test data: the November seed (spec §10) with weeks 1 and 2 checked off. */
export const novemberIncome: IncomeData = {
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
  holdings: [
    holding('STRC', 'daily', 9_840),
    holding('QDTE', 'weekly', 3_120),
    holding('YMAX', 'weekly', 1_385),
    holding('XDTE', 'weekly', 4_110),
    holding('BTCI', 'monthly', 2_452),
    holding('EGGY', 'monthly', 2_095),
    holding('CONY', 'monthly', 780),
    holding('JEPQ', 'monthly', 5_740),
  ],
  settings: (['options', 'weekly', 'monthly'] as const).map((incomeType) => ({
    effectiveYm: '2026-01',
    incomeType,
    split: balanced[incomeType],
  })),
  carryIn: {
    savings: 0,
    checking: 1_240,
    reinvest_weekly: 1_875,
    reinvest_monthly: 4_120,
    reinvest_quarterly: 0,
  },
  moves: [
    ...checked(1, [34_256, 23_904, 21_551, 34_213]),
    ...checked(2, [17_200, 11_901, 19_009, 8_805]),
  ],
};
