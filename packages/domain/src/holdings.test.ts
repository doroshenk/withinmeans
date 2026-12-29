import { describe, expect, it } from 'vitest';
import {
  addHoldingInput,
  brokerageCashCents,
  brokerageSummary,
  manualPriceSource,
  MAX_SHARES_MICRO,
  normalizeTicker,
  parseShares,
  HOLDING_PAY_LABELS,
  priceUpdatedText,
  recordShareTradeInput,
  removeHoldingInput,
  saveBrokerageCashInput,
  shareTenthsText,
  sharesText,
  shareValueCents,
  tickerError,
  tradeDraftError,
  tradePreview,
  tradePreviewText,
  updateHoldingInput,
  type HoldingItem,
  type PriceSource,
} from './holdings';

/** Spec §10: the holdings of the design's Accounts page (pay frequency, shares, price). */
const holding = (
  ticker: string,
  payFrequency: HoldingItem['payFrequency'],
  sharesMicro: number,
  priceCents: number,
): HoldingItem => ({
  id: `id-${ticker}`,
  ticker,
  payFrequency,
  sharesMicro,
  priceCents,
  priceUpdatedOn: '2026-11-15',
});

const SEEDED: HoldingItem[] = [
  holding('JEPQ', 'monthly', 395_000_000, 5_740),
  holding('STRC', 'daily', 160_000_000, 9_840),
  holding('CONY', 'monthly', 260_000_000, 780),
  holding('QDTE', 'weekly', 320_000_000, 3_120),
  holding('BTCI', 'monthly', 144_665_000, 2_452),
  holding('XDTE', 'weekly', 150_000_000, 4_110),
  holding('EGGY', 'monthly', 149_000_000, 2_095),
  holding('YMAX', 'weekly', 210_000_000, 1_385),
];

describe('P3-01 tickers (spec §3 step 7)', () => {
  it.each([
    ['cony', 'CONY'],
    ['  Strc ', 'STRC'],
    ['A', 'A'],
    ['abcdef', 'ABCDEF'],
  ])('Ticker 1–6 letters, stored upper case: %j → %s', (text, stored) => {
    expect(normalizeTicker(text)).toBe(stored);
    expect(tickerError(text)).toBeUndefined();
  });

  it.each(['', '   ', 'ABCDEFG', 'BRK.B', 'AB1', 'A B', 'É', '123'])(
    'rejects the ticker %j',
    (text) => {
      expect(normalizeTicker(text)).toBeUndefined();
      expect(tickerError(text)).toBe('Enter a ticker of 1 to 6 letters.');
    },
  );
});

describe('P3-01 shares (spec §4: decimal, 6 places)', () => {
  it.each([
    ['160', 160_000_000],
    ['144.665', 144_665_000],
    ['0.000001', 1],
    ['1,250.5', 1_250_500_000],
    ['0', 0],
    ['.5', 500_000],
  ])('Shares up to 6 decimals: %j → %d millionths', (text, micro) => {
    expect(parseShares(text)).toBe(micro);
  });

  it.each([
    '1.0000001',
    '',
    'abc',
    '5.',
    '-1',
    '1e3',
    '1.2.3',
    '$5',
    '1,25',
    '1,2345',
    '1000000.000001',
  ])('rejects %j', (text) => {
    expect(parseShares(text)).toBeUndefined();
  });

  it('accepts the most that is kept and nothing above it', () => {
    expect(parseShares('1000000')).toBe(MAX_SHARES_MICRO);
    expect(parseShares('1000000.000001')).toBeUndefined();
  });

  it.each([
    [160_000_000, '160'],
    [144_665_000, '144.665'],
    [1, '0.000001'],
    [1_250_500_000, '1250.5'],
    [0, '0'],
  ])('shows %d millionths as %s', (micro, text) => {
    expect(sharesText(micro)).toBe(text);
  });
});

describe('P3-01 value of shares (cents, halves rounded up)', () => {
  it.each([
    ['160', 9_840, 1_574_400],
    ['144.665', 2_452, 354_719], // 3,547.1858 → $3,547.19
    ['0.5', 1, 1], // half a cent rounds up
    ['0.4', 1, 0],
    ['4', 780, 3_120],
    ['0', 9_840, 0],
  ])('%s shares at %d cents is %d cents', (shares, price, value) => {
    expect(shareValueCents(parseShares(shares) ?? -1, price)).toBe(value);
  });

  it('is exact at the largest holding and price kept', () => {
    // 1,000,000 shares at $1,000,000: far past what floats keep exactly.
    expect(shareValueCents(MAX_SHARES_MICRO, 100_000_000)).toBe(100_000_000_000_000);
  });

  it('refuses a share count or price that is not a whole number', () => {
    expect(() => shareValueCents(1.5, 100)).toThrow(RangeError);
    expect(() => shareValueCents(1, 1.5)).toThrow(RangeError);
  });
});

describe('P3-01 brokerage value (spec §5.8)', () => {
  it('Brokerage value = Σ shares × price + brokerage cash ($66,171.24 + $154.45)', () => {
    const summary = brokerageSummary(SEEDED, 15_445);

    expect(summary.holdingsCents).toBe(6_617_124);
    expect(summary.cashCents).toBe(15_445);
    expect(summary.totalCents).toBe(6_632_569);
  });

  it('lists the holdings by how often they pay, then by ticker, as the design does', () => {
    const rows = brokerageSummary(SEEDED, 0).rows;

    expect(rows.map((r) => r.ticker)).toEqual([
      'STRC',
      'QDTE',
      'XDTE',
      'YMAX',
      'BTCI',
      'CONY',
      'EGGY',
      'JEPQ',
    ]);
    expect(rows.map((r) => r.valueCents)).toEqual([
      1_574_400, 998_400, 616_500, 290_850, 354_719, 202_800, 312_155, 2_267_300,
    ]);
  });

  it('shows each holding’s share of the holdings, to a tenth of a percent', () => {
    const rows = brokerageSummary(SEEDED, 15_445).rows;

    expect(rows.map((r) => shareTenthsText(r.shareTenths))).toEqual([
      '23.8%',
      '15.1%',
      '9.3%',
      '4.4%',
      '5.4%',
      '3.1%',
      '4.7%',
      '34.3%',
    ]);
  });

  it('with no holdings: only cash, and no shares to divide', () => {
    expect(brokerageSummary([], 15_445)).toEqual({
      rows: [],
      holdingsCents: 0,
      cashCents: 15_445,
      totalCents: 15_445,
    });
  });

  it('a holding with no price is worth nothing, and its share is 0%', () => {
    const summary = brokerageSummary(
      [holding('NEW', 'none', 10_000_000, 0), SEEDED[1] as HoldingItem],
      0,
    );

    expect(summary.rows.find((r) => r.ticker === 'NEW')).toMatchObject({
      valueCents: 0,
      shareTenths: 0,
    });
    expect(summary.holdingsCents).toBe(1_574_400);
  });

  it('with only unpriced holdings there is nothing to divide: every share is 0%', () => {
    const summary = brokerageSummary([holding('NEW', 'none', 10_000_000, 0)], 100);

    expect(summary.holdingsCents).toBe(0);
    expect(summary.totalCents).toBe(100);
    expect(summary.rows[0]?.shareTenths).toBe(0);
  });

  it.each([
    [0, '0.0%'],
    [1, '0.1%'],
    [238, '23.8%'],
    [1000, '100.0%'],
  ])('shows %d tenths as %s', (tenths, text) => {
    expect(shareTenthsText(tenths)).toBe(text);
  });
});

describe('P3-01 brokerage cash (spec §5.8)', () => {
  const trade = (
    date: string,
    side: 'buy' | 'sell',
    totalCents: number,
    recordedAt = `${date}T15:00:00Z`,
  ) => ({ date, side, totalCents, recordedAt });
  const snapshot = (balanceCents: number, date: string, recordedAt = `${date}T12:00:00Z`) => ({
    balanceCents,
    date,
    recordedAt,
  });

  it('is the last cash snapshot, less buys and plus sells made after it', () => {
    const cash = brokerageCashCents({
      snapshot: snapshot(15_445, '2026-11-18'),
      trades: [
        trade('2026-11-19', 'buy', 3_120),
        trade('2026-11-20', 'sell', 1_000),
        trade('2026-11-21', 'buy', 500),
      ],
    });

    expect(cash).toBe(15_445 - 3_120 + 1_000 - 500);
  });

  it('ignores trades dated before the snapshot: it already counts them', () => {
    const cash = brokerageCashCents({
      snapshot: snapshot(15_445, '2026-11-18'),
      trades: [trade('2026-11-17', 'buy', 9_999), trade('2026-11-10', 'sell', 9_999)],
    });

    expect(cash).toBe(15_445);
  });

  it('a trade of the snapshot’s own day counts if it was recorded after the cash was entered', () => {
    const cash = brokerageCashCents({
      snapshot: snapshot(15_445, '2026-11-18', '2026-11-18T12:00:00Z'),
      trades: [trade('2026-11-18', 'buy', 3_120, '2026-11-18T12:00:01Z')],
    });

    expect(cash).toBe(15_445 - 3_120);
  });

  it('a trade of the snapshot’s own day recorded before the cash was entered is already in it', () => {
    const cash = brokerageCashCents({
      snapshot: snapshot(15_445, '2026-11-18', '2026-11-18T12:00:00Z'),
      trades: [
        trade('2026-11-18', 'buy', 3_120, '2026-11-18T11:59:59Z'),
        trade('2026-11-18', 'sell', 3_120, '2026-11-18T12:00:00Z'),
      ],
    });

    expect(cash).toBe(15_445);
  });

  it('with no snapshot, starts from $0 and counts every trade', () => {
    expect(
      brokerageCashCents({
        snapshot: null,
        trades: [trade('2026-11-01', 'sell', 5_000), trade('2026-11-02', 'buy', 1_200)],
      }),
    ).toBe(3_800);
    expect(brokerageCashCents({ snapshot: null, trades: [] })).toBe(0);
  });

  it('can go below zero: a buy above the cash is only warned about', () => {
    expect(
      brokerageCashCents({
        snapshot: snapshot(1_000, '2026-11-18'),
        trades: [trade('2026-11-19', 'buy', 3_000)],
      }),
    ).toBe(-2_000);
  });
});

describe('P3-01 a buy or sell (spec §5.8, design/Accounts.png)', () => {
  const buyCony = {
    ticker: 'CONY',
    side: 'buy' as const,
    sharesMicro: 4_000_000,
    priceCents: 780,
    ownedMicro: 260_000_000,
    cashCents: 15_445,
  };

  it('A buy changes shares and cash: 260 → 264 shares, $154.45 → $123.25', () => {
    const preview = tradePreview(buyCony);

    expect(preview).toEqual({
      totalCents: 3_120,
      cashAfterCents: 12_325,
      sharesAfterMicro: 264_000_000,
      warning: null,
      error: null,
    });
    expect(tradePreviewText(buyCony, preview)).toBe(
      'Cost $31.20 · brokerage cash $154.45 → $123.25 · CONY 260 → 264 shares',
    );
  });

  it('A buy above available cash shows a warning, and still goes ahead', () => {
    const preview = tradePreview({ ...buyCony, sharesMicro: 25_000_000 });

    expect(preview.totalCents).toBe(19_500);
    expect(preview.cashAfterCents).toBe(-4_055);
    expect(preview.warning).toBe('This buy costs $40.55 more than the $154.45 cash in brokerage.');
    expect(preview.error).toBeNull();
  });

  it('a buy that costs exactly the cash is not a warning', () => {
    expect(tradePreview({ ...buyCony, cashCents: 3_120 }).warning).toBeNull();
    expect(tradePreview({ ...buyCony, cashCents: 3_119 }).warning).toBe(
      'This buy costs $0.01 more than the $31.19 cash in brokerage.',
    );
  });

  it('warns about a buy when the cash is already below zero', () => {
    expect(tradePreview({ ...buyCony, cashCents: -500 }).warning).toBe(
      'This buy costs $36.20 more than the −$5.00 cash in brokerage.',
    );
  });

  it('a sell brings cash in and takes shares out', () => {
    const sell = { ...buyCony, side: 'sell' as const, sharesMicro: 10_000_000 };
    const preview = tradePreview(sell);

    expect(preview).toEqual({
      totalCents: 7_800,
      cashAfterCents: 23_245,
      sharesAfterMicro: 250_000_000,
      warning: null,
      error: null,
    });
    expect(tradePreviewText(sell, preview)).toBe(
      'Proceeds $78.00 · brokerage cash $154.45 → $232.45 · CONY 260 → 250 shares',
    );
  });

  it('cannot sell more than is owned', () => {
    const preview = tradePreview({
      ...buyCony,
      side: 'sell',
      sharesMicro: 260_000_001,
    });

    expect(preview.error).toBe('You only own 260 shares of CONY.');
    expect(tradePreview({ ...buyCony, side: 'sell', sharesMicro: 260_000_000 }).error).toBeNull();
  });

  it('shows nothing to preview until there are shares and a price', () => {
    expect(tradePreview({ ...buyCony, sharesMicro: 0 })).toMatchObject({
      totalCents: 0,
      error: 'Enter the number of shares.',
    });
    expect(tradePreview({ ...buyCony, priceCents: 0 })).toMatchObject({
      error: 'Enter the price per share.',
    });
  });

  const draft = {
    ticker: 'CONY',
    sharesText: '4',
    priceText: '7.80',
    date: '2026-11-18',
  };

  it('checks the form: a ticker, shares, a price and a real date', () => {
    expect(tradeDraftError(draft)).toBeUndefined();
    expect(tradeDraftError({ ...draft, ticker: '' })).toBe('Pick a ticker.');
    expect(tradeDraftError({ ...draft, sharesText: '' })).toBe(
      'Enter the number of shares (up to 6 decimals).',
    );
    expect(tradeDraftError({ ...draft, sharesText: '0' })).toBe('Enter the number of shares.');
    expect(tradeDraftError({ ...draft, priceText: '' })).toBe('Enter the price per share.');
    expect(tradeDraftError({ ...draft, priceText: '0' })).toBe('Enter the price per share.');
    expect(tradeDraftError({ ...draft, priceText: '1,000,000' })).toBeUndefined();
    expect(tradeDraftError({ ...draft, priceText: '1,000,000.01' })).toBe(
      'Enter a price of $1,000,000 or less.',
    );
    expect(tradeDraftError({ ...draft, date: '2026-02-30' })).toBe('Pick the date of the trade.');
    expect(tradeDraftError({ ...draft, date: '' })).toBe('Pick the date of the trade.');
  });
});

describe('P3-01 prices (spec §11: manual now, an API later)', () => {
  it('the manual source hands back the prices that are stored, by ticker', async () => {
    const source: PriceSource = manualPriceSource(SEEDED);

    const prices = await source.prices(['CONY', 'STRC', 'NOPE']);

    expect([...prices]).toEqual([
      ['CONY', { priceCents: 780, asOf: '2026-11-15' }],
      ['STRC', { priceCents: 9_840, asOf: '2026-11-15' }],
    ]);
  });

  it('leaves out a holding whose price was never entered', async () => {
    const source = manualPriceSource([
      { ...holding('NEW', 'none', 1_000_000, 0), priceUpdatedOn: null },
    ]);

    expect((await source.prices(['NEW'])).size).toBe(0);
  });

  it('is only a contract, so a feed can be plugged in later', async () => {
    const feed: PriceSource = {
      prices: (tickers) =>
        Promise.resolve(new Map(tickers.map((t) => [t, { priceCents: 100, asOf: '2026-11-18' }]))),
    };

    expect((await feed.prices(['AAA'])).get('AAA')).toEqual({
      priceCents: 100,
      asOf: '2026-11-18',
    });
  });

  it.each([
    ['2026-11-18', 'Updated today'],
    ['2026-11-17', 'Updated yesterday'],
    ['2026-11-15', 'Updated 3 days ago'],
    ['2026-10-19', 'Updated 30 days ago'],
    [null, 'Price not entered'],
  ])('says when a price was updated: %s', (updatedOn, text) => {
    expect(priceUpdatedText(updatedOn, '2026-11-18')).toBe(text);
  });

  it('shows a price dated after today as today', () => {
    expect(priceUpdatedText('2026-11-19', '2026-11-18')).toBe('Updated today');
  });
});

describe('P3-01 labels', () => {
  it('names each way of paying', () => {
    expect(HOLDING_PAY_LABELS).toEqual({
      daily: 'Daily',
      weekly: 'Weekly',
      monthly: 'Monthly',
      quarterly: 'Quarterly', // F-04
      none: 'None',
    });
  });
});

describe('P3-01 API inputs', () => {
  const id = '11111111-1111-4111-8111-111111111111';

  it('addHoldingInput stores the ticker in upper case', () => {
    expect(
      addHoldingInput.parse({
        ticker: ' cony ',
        payFrequency: 'monthly',
        sharesMicro: 260_000_000,
        priceCents: 780,
      }),
    ).toEqual({
      ticker: 'CONY',
      payFrequency: 'monthly',
      sharesMicro: 260_000_000,
      priceCents: 780,
    });
  });

  it.each([
    { ticker: 'TOOLONGX' },
    { ticker: 'AB1' },
    { payFrequency: 'hourly' },
    { sharesMicro: -1 },
    { sharesMicro: 1.5 },
    { sharesMicro: MAX_SHARES_MICRO + 1 },
    { priceCents: -1 },
    { priceCents: 100_000_001 },
  ])('addHoldingInput rejects %o', (over) => {
    const ok = { ticker: 'CONY', payFrequency: 'monthly', sharesMicro: 1, priceCents: 780 };
    expect(addHoldingInput.safeParse({ ...ok, ...over }).success).toBe(false);
  });

  it('updateHoldingInput changes the shares, the price or both, never nothing', () => {
    expect(updateHoldingInput.safeParse({ id, sharesMicro: 5 }).success).toBe(true);
    expect(updateHoldingInput.safeParse({ id, priceCents: 5 }).success).toBe(true);
    expect(updateHoldingInput.safeParse({ id, sharesMicro: 5, priceCents: 5 }).success).toBe(true);
    expect(updateHoldingInput.safeParse({ id }).success).toBe(false);
    expect(updateHoldingInput.safeParse({ id: 'x', priceCents: 5 }).success).toBe(false);
  });

  it('removeHoldingInput needs an id', () => {
    expect(removeHoldingInput.safeParse({ id }).success).toBe(true);
    expect(removeHoldingInput.safeParse({ id: 'x' }).success).toBe(false);
  });

  const trade = {
    ticker: 'cony',
    side: 'buy',
    date: '2026-11-18',
    sharesMicro: 4_000_000,
    priceCents: 780,
  };

  it('recordShareTradeInput takes a buy or sell of a holding, with an optional new price', () => {
    expect(recordShareTradeInput.parse({ ...trade, updatePrice: true })).toEqual({
      ...trade,
      ticker: 'CONY',
      updatePrice: true,
    });
    expect(recordShareTradeInput.parse({ ...trade, side: 'sell' }).side).toBe('sell');
  });

  it.each([
    { side: 'hold' },
    { date: '2026-02-30' },
    { date: '18/11/2026' },
    { sharesMicro: 0 },
    { sharesMicro: 1.5 },
    { priceCents: 0 },
    { ticker: 'AB1' },
  ])('recordShareTradeInput rejects %o', (over) => {
    expect(recordShareTradeInput.safeParse({ ...trade, ...over }).success).toBe(false);
  });

  it('saveBrokerageCashInput takes whole dollars and cents, not below zero', () => {
    expect(saveBrokerageCashInput.safeParse({ cashCents: 15_445 }).success).toBe(true);
    expect(saveBrokerageCashInput.safeParse({ cashCents: 0 }).success).toBe(true);
    expect(saveBrokerageCashInput.safeParse({ cashCents: -1 }).success).toBe(false);
    expect(saveBrokerageCashInput.safeParse({ cashCents: 1.5 }).success).toBe(false);
  });
});

describe('P3-08: reinvest moves go into the brokerage cash (spec §5.8)', () => {
  const entered = '2026-11-18T12:00:00.000Z';
  const snapshot = { balanceCents: 10_000, date: '2026-11-18', recordedAt: entered };
  const reinvestMoves = [
    { movedCents: 1_385, recordedAt: '2026-11-18T11:00:00.000Z' },
    { movedCents: 13_407, recordedAt: '2026-11-18T13:00:00.000Z' },
  ];

  it('adds the moves recorded since the cash was entered', () => {
    expect(brokerageCashCents({ snapshot, trades: [], reinvestMoves })).toBe(23_407);
  });

  it('adds them all when no cash was ever entered', () => {
    expect(brokerageCashCents({ snapshot: null, trades: [], reinvestMoves })).toBe(14_792);
  });
});
