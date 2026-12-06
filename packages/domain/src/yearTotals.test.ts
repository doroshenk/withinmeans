import { describe, expect, it } from 'vitest';
import { formatMoney } from './money';
import { monthChanges, netChipText, yearTotals, type YearMonthInput } from './yearTotals';

// Jan–Nov 2026 from the design's month-by-month table: [paychecks & other, moved, money out].
const TABLE: [number, number, number][] = [
  [620_000, 31_000, 548_000],
  [620_000, 33_200, 512_000],
  [620_000, 35_700, 748_000],
  [645_000, 32_000, 531_000],
  [645_000, 38_500, 564_000],
  [645_000, 36_800, 612_000],
  [645_000, 41_000, 542_000],
  [645_000, 43_300, 558_000],
  [645_000, 40_900, 526_000],
  [645_000, 46_400, 571_000],
  [703_138, 35_805, 563_957], // November, T8
];

const at = <T>(list: readonly T[], index: number): T => {
  const item = list[index];
  if (item === undefined) throw new Error(`no item ${index}`);
  return item;
};

const monthInput = (
  index: number,
  [other, moved, out]: [number, number, number],
  investmentCents = 150_000 + index * 10_000,
): YearMonthInput => ({
  ym: `2026-${String(index + 1).padStart(2, '0')}`,
  started: true,
  cashflow: {
    paychecks: [],
    otherIncome: [{ amountCents: other }],
    bills: [{ estimateCents: out, actualCents: null }],
    cards: [],
    checkingMovedCents: moved,
  },
  investmentCents,
});

const notStarted = (ym: string): YearMonthInput => ({
  ym,
  started: false,
  cashflow: { paychecks: [], otherIncome: [], bills: [], cards: [] },
  investmentCents: 0,
});

const seededYear = (): YearMonthInput[] => [
  ...TABLE.map((row, i) => monthInput(i, row)),
  notStarted('2026-12'),
];

describe('P4-01 year totals (spec §5.6, §6.1)', () => {
  it('Year totals equal the sum of the months', () => {
    const year = yearTotals(seededYear());
    const sum = (pick: (r: (typeof year.rows)[number]) => number) =>
      year.rows.reduce((total, row) => total + pick(row), 0);
    expect(year.moneyInCents).toBe(sum((r) => r.moneyInCents));
    expect(year.moneyOutCents).toBe(sum((r) => r.moneyOutCents));
    expect(year.keptCents).toBe(sum((r) => r.netCents));
    expect(year.keptCents).toBe(year.moneyInCents - year.moneyOutCents);
    expect(year.investmentCents).toBe(
      seededYear().reduce((total, m) => total + m.investmentCents, 0),
    );
    expect(formatMoney(year.moneyOutCents)).toBe('$62,759.57');
  });

  it('a month that has not started stays out of the totals and its row is empty', () => {
    const year = yearTotals(seededYear());
    const december = at(year.rows, 11);
    expect(december).toMatchObject({
      ym: '2026-12',
      name: 'December',
      started: false,
      moneyInCents: 0,
      spentPct: null,
      status: null,
    });
    expect(year.rows.filter((r) => r.started)).toHaveLength(11);
  });

  it('a started month with no moves recorded has nothing moved to checking', () => {
    const cashflow = {
      paychecks: [],
      otherIncome: [{ amountCents: 100_000 }],
      bills: [],
      cards: [],
    };
    const row = at(yearTotals([{ ...monthInput(0, [0, 0, 0]), cashflow }]).rows, 0);
    expect(row.movedCents).toBe(0);
    expect(row.moneyInCents).toBe(100_000);
  });

  it('T11: March has money in $6,557, kept −$923, 114% and Over', () => {
    const march = at(yearTotals(seededYear()).rows, 2);
    expect(march.paychecksAndOtherCents).toBe(620_000);
    expect(march.movedCents).toBe(35_700);
    expect(march.moneyInCents).toBe(655_700);
    expect(march.netCents).toBe(-92_300);
    expect(march.spentPct).toBe(114);
    expect(march.status).toBe('over');
  });

  it('T8: November has money in $7,389.43, kept $1,749.86, 76% and Within means', () => {
    const november = at(yearTotals(seededYear()).rows, 10);
    expect(november.moneyInCents).toBe(738_943);
    expect(november.moneyOutCents).toBe(563_957);
    expect(november.netCents).toBe(174_986);
    expect(november.spentPct).toBe(76);
    expect(november.status).toBe('within');
  });

  it('Verdict text matches the §5.6 template for a seeded year', () => {
    const year = yearTotals(seededYear());
    expect(year.spentPct).toBe(84);
    expect(year.overMonths).toEqual(['March']);
    expect(year.tightMonths).toEqual(['June']);
    expect(year.verdict).toBe(
      "You've spent 84% of what came in. March went over. 1 month (June) ran tight.",
    );
  });

  it('the verdict names several months and says so when none went over or ran tight', () => {
    const two = yearTotals([
      monthInput(0, [100_000, 0, 150_000]),
      monthInput(1, [100_000, 0, 120_000]),
      monthInput(2, [100_000, 0, 90_000]),
      monthInput(3, [100_000, 0, 95_000]),
    ]);
    expect(two.verdict).toBe(
      "You've spent 114% of what came in. January and February went over. 2 months (March, April) ran tight.",
    );
    const calm = yearTotals([monthInput(0, [100_000, 0, 50_000])]);
    expect(calm.verdict).toBe(
      "You've spent 50% of what came in. No months went over. No months ran tight.",
    );
    const three = yearTotals([
      monthInput(0, [100_000, 0, 150_000]),
      monthInput(1, [100_000, 0, 150_000]),
      monthInput(2, [100_000, 0, 150_000]),
    ]);
    expect(three.verdict).toContain('January, February and March went over.');
  });

  it('with nothing in, there is no spent % and the verdict says nothing has come in yet', () => {
    const empty = yearTotals([notStarted('2026-01')]);
    expect(empty.spentPct).toBeNull();
    expect(empty.savingsRatePct).toBeNull();
    expect(empty.verdict).toBe('Nothing has come in yet this year.');
    expect(empty.keptCents).toBe(0);
  });

  it('savings rate is the share of money in that was kept', () => {
    expect(yearTotals(seededYear()).savingsRatePct).toBe(16);
    expect(yearTotals([monthInput(0, [100_000, 0, 150_000])]).savingsRatePct).toBe(-50);
  });

  it('investment tiles: moved to checking, its share of the total, and growth since January', () => {
    const months = [
      monthInput(0, [100_000, 20_000, 0], 100_000),
      monthInput(1, [100_000, 20_000, 0], 130_000),
    ];
    const year = yearTotals(months);
    expect(year.investmentCents).toBe(230_000);
    expect(year.investmentMovedCents).toBe(40_000);
    expect(year.investmentMovedPct).toBe(17);
    expect(year.investmentGrowthPct).toBe(30);
  });

  it('investment growth is null with no starting income, and can be negative', () => {
    expect(
      yearTotals([monthInput(0, [1, 0, 0], 0), monthInput(1, [1, 0, 0], 5)]).investmentGrowthPct,
    ).toBeNull();
    expect(
      yearTotals([monthInput(0, [1, 0, 0], 200), monthInput(1, [1, 0, 0], 150)])
        .investmentGrowthPct,
    ).toBe(-25);
    expect(yearTotals([notStarted('2026-01')]).investmentMovedPct).toBeNull();
  });

  it('T12: rows use the status thresholds 85 within, 86 tight, 100 tight, 101 over', () => {
    const status = (out: number) =>
      at(yearTotals([monthInput(0, [10_000, 0, out])]).rows, 0).status;
    expect(status(8_500)).toBe('within');
    expect(status(8_600)).toBe('tight');
    expect(status(10_000)).toBe('tight');
    expect(status(10_100)).toBe('over');
  });
});

describe('P4-01 changes vs the previous month (spec §6.1)', () => {
  const rowsOf = () => yearTotals(seededYear()).rows;

  it('is the difference in money in, money out and net', () => {
    const rows = rowsOf();
    expect(monthChanges(at(rows, 9), at(rows, 10))).toEqual({
      moneyInCents: 47_543, // $475.43 vs Oct, as in the design
      moneyOutCents: -7_043, // $70.43 less
      netCents: 54_586,
    });
  });

  it('is null when either month has not started', () => {
    const rows = rowsOf();
    expect(monthChanges(at(rows, 10), at(rows, 11))).toBeNull();
    expect(monthChanges(at(rows, 11), at(rows, 10))).toBeNull();
  });
});

describe('P4-01 month chip net (spec §6.1)', () => {
  it('shows net in thousands with one decimal and a sign', () => {
    expect(netChipText(103_000)).toBe('+$1.0k');
    expect(netChipText(174_986)).toBe('+$1.7k');
    expect(netChipText(-92_300)).toBe('−$0.9k');
    expect(netChipText(0)).toBe('$0.0k');
    expect(netChipText(4_999)).toBe('+$0.0k');
  });
});
