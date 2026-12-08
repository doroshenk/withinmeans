import { describe, expect, it } from 'vitest';
import { yearBalances, type BalanceEntry, type YearBalancesInput } from './yearBalances';

const entry = (date: string, balanceCents: number, time = '12:00'): BalanceEntry => ({
  date,
  balanceCents,
  recordedAt: `${date}T${time}:00.000Z`,
});

const input = (over: Partial<YearBalancesInput> = {}): YearBalancesInput => ({
  year: 2026,
  firstYm: '2025-01',
  accounts: [],
  brokerage: null,
  statements: [],
  ...over,
});

describe('P5-02 balances, start to finish (spec §5.12)', () => {
  it('takes each account’s balance as of January 1 and December 31', () => {
    const { balances } = yearBalances(
      input({
        accounts: [
          {
            name: 'Checking',
            entries: [
              entry('2027-01-04', 999),
              entry('2026-11-17', 115_000),
              entry('2025-12-30', 105_000),
              entry('2025-11-01', 1),
            ],
          },
        ],
      }),
    );

    expect(balances).toEqual([{ name: 'Checking', startCents: 105_000, endCents: 115_000 }]);
  });

  it('counts a balance dated January 1, and takes the later of two on one day', () => {
    const { balances } = yearBalances(
      input({
        accounts: [
          {
            name: 'Savings',
            entries: [entry('2026-01-01', 200, '09:00'), entry('2026-01-01', 300, '10:00')],
          },
        ],
      }),
    );

    expect(balances).toEqual([{ name: 'Savings', startCents: 300, endCents: 300 }]);
  });

  it('knows nothing before the first balance was entered', () => {
    const { balances } = yearBalances(
      input({
        accounts: [
          { name: 'New', entries: [entry('2026-03-02', 5_000)] },
          { name: 'Empty', entries: [] },
        ],
      }),
    );

    expect(balances).toEqual([
      { name: 'New', startCents: null, endCents: 5_000 },
      { name: 'Empty', startCents: null, endCents: null },
    ]);
  });

  const brokerage: NonNullable<YearBalancesInput['brokerage']> = {
    holdings: [{ ticker: 'QDTE', sharesMicro: 30_000_000, priceCents: 1_000 }],
    trades: [
      {
        ticker: 'QDTE',
        side: 'buy',
        sharesMicro: 10_000_000,
        totalCents: 9_000,
        date: '2026-04-01',
        recordedAt: '2026-04-01T12:00:00.000Z',
      },
      {
        ticker: 'QDTE',
        side: 'buy',
        sharesMicro: 5_000_000,
        totalCents: 4_000,
        date: '2027-01-05',
        recordedAt: '2027-01-05T12:00:00.000Z',
      },
    ],
    cash: [entry('2025-12-31', 50_000)],
    reinvestMoves: [
      { ym: '2026-05', movedCents: 2_000, recordedAt: '2026-05-06T12:00:00.000Z' },
      { ym: '2027-01', movedCents: 700, recordedAt: '2027-01-06T12:00:00.000Z' },
    ],
  };

  it('values the brokerage with the shares and cash of that day, at today’s prices', () => {
    const { balances } = yearBalances(input({ brokerage }));

    expect(balances).toEqual([
      {
        name: 'Brokerage',
        // 15 shares before the two buys ($150) + $500 cash.
        startCents: 65_000,
        // 25 shares before January's buy ($250) + $500 − $90 + $20.
        endCents: 68_000,
      },
    ]);
  });

  it('has no January 1 brokerage for a household that began later', () => {
    const [row] = yearBalances(input({ brokerage, firstYm: '2026-02' })).balances;

    expect(row).toMatchObject({ startCents: null, endCents: 68_000 });
  });

  it('has no brokerage figures for a year before the household began, or before any month', () => {
    for (const firstYm of ['2027-01', null]) {
      const [row] = yearBalances(input({ brokerage, firstYm })).balances;

      expect(row).toMatchObject({ startCents: null, endCents: null });
    }
  });

  const statement = (
    cardId: string,
    ym: string,
    statementCents: number,
    paidCents: number | null,
  ) => ({ cardId, ym, statementCents, paidCents });

  it('owes what was left unpaid on last December’s statements, then on the latest ones', () => {
    const { cardsOwed } = yearBalances(
      input({
        statements: [
          statement('a', '2025-11', 999_999, null),
          statement('a', '2026-11', 80_000, 30_000),
          statement('a', '2025-12', 100_000, 40_000),
          statement('b', '2025-12', 31_000, null),
          statement('b', '2026-06', 40_000, 40_000),
          statement('a', '2027-01', 999_999, null),
        ],
      }),
    );

    expect(cardsOwed).toEqual({ startCents: 91_000, endCents: 50_000 });
  });

  it('shows no debt either end for cards always paid in full', () => {
    const { cardsOwed } = yearBalances(
      input({
        statements: [
          statement('a', '2025-12', 131_000, 131_000),
          statement('a', '2026-11', 128_400, 128_400),
        ],
      }),
    );

    expect(cardsOwed).toEqual({ startCents: 0, endCents: 0 });
  });

  it('has no starting debt with no December statement, and none at all with no cards', () => {
    const late = yearBalances(input({ statements: [statement('a', '2026-03', 500, null)] }));

    expect(late.cardsOwed).toEqual({ startCents: null, endCents: 500 });
    expect(yearBalances(input()).cardsOwed).toBeNull();
  });
});
