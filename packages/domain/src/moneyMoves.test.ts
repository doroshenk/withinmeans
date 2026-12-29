import { describe, expect, it } from 'vitest';
import type { Week } from './dates';
import { investmentIncome } from './investmentIncome';
import {
  applyMoveSuggestionInput,
  checkOffMoveInput,
  defaultMoveCents,
  moveKeyInput,
  moveRefusal,
  moneyMoves,
  moveError,
  newMoney,
  type MoneyMoveItem,
} from './moneyMoves';
import type { OptionTradeItem } from './options';
import { BUCKETS, SPLIT_PRESETS, type BucketAmounts, type SplitSet } from './splits';

const amounts = (
  savings: number,
  checking: number,
  reinvest_weekly: number,
  reinvest_monthly: number,
  reinvest_quarterly = 0,
): BucketAmounts => ({ savings, checking, reinvest_weekly, reinvest_monthly, reinvest_quarterly });

const NOTHING = amounts(0, 0, 0, 0);
const balanced = (SPLIT_PRESETS[0] as (typeof SPLIT_PRESETS)[number]).splits;
/** Every income type split the same way. */
const same = (split: BucketAmounts): SplitSet => ({
  options: split,
  quarterly: split,
  weekly: split,
  monthly: split,
});

const trade = (openDate: string, premiumCents: number): OptionTradeItem => ({
  id: openDate,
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
const paid = (date: string, amountCents: number, incomeType: 'weekly' | 'monthly') => ({
  date,
  amountCents,
  incomeType,
});

/** The November seed (spec §10), one record for each week and income type. */
const november = investmentIncome('2026-11', {
  trades: [trade('2026-11-03', 53_000), trade('2026-11-10', 43_000)],
  dividends: [
    paid('2026-11-05', 13_434, 'weekly'),
    paid('2026-11-12', 13_204, 'weekly'),
    paid('2026-11-17', 1_235, 'weekly'),
    paid('2026-11-03', 43_525, 'monthly'),
    paid('2026-11-17', 23_920, 'monthly'),
  ],
});
const fromOctober = amounts(0, 1_240, 1_875, 4_120);

const week = (n: Week, moved: BucketAmounts): MoneyMoveItem[] =>
  BUCKETS.map((bucket) => ({ week: n, bucket, movedCents: moved[bucket] }));

/** Weeks 1 and 2 as the design has them: checked off, with some reinvest cash left each time. */
const moved = [
  ...week(1, amounts(34_256, 23_904, 21_551, 34_213)),
  ...week(2, amounts(17_200, 11_901, 19_009, 8_805)),
];

const month = (moves: readonly MoneyMoveItem[]) =>
  moneyMoves({ income: november, splits: balanced, carryIn: fromOctober, moves });

const column = (
  result: ReturnType<typeof moneyMoves>,
  n: Week,
  key: 'carryInCents' | 'newCents' | 'availableCents' | 'movedCents' | 'carryOutCents',
): BucketAmounts => {
  const { buckets } = result.weeks[n];
  return amounts(
    buckets.savings[key],
    buckets.checking[key],
    buckets.reinvest_weekly[key],
    buckets.reinvest_monthly[key],
  );
};

describe('P3-06 new money by bucket', () => {
  it('adds up each income type’s share, then rounds each bucket once', () => {
    // November week 3: checking is 308.75 + 4,784 cents, rounded once.
    expect(
      newMoney({ options: 0, weekly: 1_235, monthly: 23_920, quarterly: 0 }, balanced),
    ).toEqual(amounts(7_176, 5_093, 926, 11_960));
  });

  it('Rounding leftover cent goes to the bucket with the largest share', () => {
    // 10 cents at 25/45/15/15 rounds to 3 + 5 + 2 + 2 = 12: checking gives the 2 back.
    expect(
      newMoney({ options: 10, weekly: 0, monthly: 0, quarterly: 0 }, same(amounts(25, 45, 15, 15))),
    ).toEqual(amounts(3, 3, 2, 2));
    // 101 cents at 20/20/20/40 rounds to 20 + 20 + 20 + 40 = 100: the monthly bucket takes 1.
    expect(
      newMoney(
        { options: 101, weekly: 0, monthly: 0, quarterly: 0 },
        same(amounts(20, 20, 20, 40)),
      ),
    ).toEqual(amounts(20, 20, 20, 41));
  });

  it('the largest share is the largest across income types; the first wins when level', () => {
    // Week 1: four half cents round up, 2 over, off savings ($342.575, the largest).
    expect(
      newMoney({ options: 53_000, weekly: 13_434, monthly: 43_525, quarterly: 0 }, balanced),
    ).toEqual(amounts(34_256, 22_664, 20_676, 32_363));
    expect(
      newMoney({ options: 1, weekly: 0, monthly: 0, quarterly: 0 }, same(amounts(0, 50, 50, 0))),
    ).toEqual(amounts(0, 0, 1, 0));
  });

  it('never takes a bucket below $0 to give back rounding', () => {
    // 2 cents at a quarter each rounds to 1 each, 2 over.
    expect(
      newMoney({ options: 2, weekly: 0, monthly: 0, quarterly: 0 }, same(amounts(25, 25, 25, 25))),
    ).toEqual(amounts(0, 0, 1, 1));
  });

  it('is nothing when nothing came in', () => {
    expect(newMoney({ options: 0, weekly: 0, monthly: 0, quarterly: 0 }, balanced)).toEqual(
      NOTHING,
    );
  });
});

describe('P3-06 money moves, week by week', () => {
  it('T4: November week 3 available = savings $71.76, checking $50.93, reinvest weekly $14.20, reinvest monthly $140.25 (total $277.14)', () => {
    const result = month(moved);

    expect(column(result, 3, 'carryInCents')).toEqual(amounts(0, 0, 494, 2_065));
    expect(column(result, 3, 'newCents')).toEqual(amounts(7_176, 5_093, 926, 11_960));
    expect(column(result, 3, 'availableCents')).toEqual(amounts(7_176, 5_093, 1_420, 14_025));
    expect(result.weeks[3].totals).toEqual({
      carryInCents: 2_559,
      newCents: 25_155,
      availableCents: 27_714,
      movedCents: 0,
      carryOutCents: 27_714,
    });
    expect(result.weeks[3].doneCount).toBe(0);
  });

  it('starts week 1 from the carry-in and carries what is left into week 2', () => {
    const result = month(moved);

    expect(column(result, 1, 'carryInCents')).toEqual(fromOctober);
    expect(column(result, 1, 'availableCents')).toEqual(amounts(34_256, 23_904, 22_551, 36_483));
    expect(result.weeks[1].totals.carryOutCents).toBe(3_270);
    expect(column(result, 2, 'carryInCents')).toEqual(column(result, 1, 'carryOutCents'));
    expect(result.weeks[2].totals.movedCents).toBe(56_915);
    expect(result.weeks[2].doneCount).toBe(5); // F-04: all five checked off, reinvest quarterly at $0
    expect(result.carryInCents).toBe(7_235);
    expect(result.movedCents).toBe(170_839);
  });

  it('carries what is available into the next month when later weeks have no income or moves', () => {
    const result = month(moved);

    expect(result.weeks[4].totals).toMatchObject({ newCents: 0, availableCents: 27_714 });
    expect(result.carryOut).toEqual(amounts(7_176, 5_093, 1_420, 14_025));
    expect(result.carryOutCents).toBe(27_714);
  });

  it('T7: moving $13.85 of $14.20 carries $0.35 into week 4', () => {
    const result = month([...moved, { week: 3, bucket: 'reinvest_weekly', movedCents: 1_385 }]);

    expect(result.weeks[3].buckets.reinvest_weekly).toEqual({
      carryInCents: 494,
      newCents: 926,
      availableCents: 1_420,
      movedCents: 1_385,
      carryOutCents: 35,
      done: true,
    });
    expect(result.weeks[4].buckets.reinvest_weekly.carryInCents).toBe(35);
    expect(result.weeks[3].buckets.savings.done).toBe(false);
    expect(result.weeks[3].doneCount).toBe(1);
  });

  it('a move of $0 is done, and carries everything', () => {
    const result = month([{ week: 1, bucket: 'savings', movedCents: 0 }]);

    expect(result.weeks[1].buckets.savings).toMatchObject({ done: true, carryOutCents: 34_256 });
    // F-03: it counts as done ("{done} of 4 done"), and all of it is the next week's carry-in.
    expect(result.weeks[1].doneCount).toBe(1);
    expect(result.weeks[2].buckets.savings.carryInCents).toBe(34_256);
  });

  it('a move larger than what is now available carries the difference as owed', () => {
    // Income can be removed after its move was checked off: the next money makes it up.
    const result = month([{ week: 1, bucket: 'savings', movedCents: 35_000 }]);

    expect(result.weeks[1].buckets.savings.carryOutCents).toBe(-744);
    expect(result.weeks[2].buckets.savings.availableCents).toBe(16_456);
  });
});

describe('P3-06 checking off a move', () => {
  it('records what is available by default, and never less than $0', () => {
    expect(defaultMoveCents(1_420)).toBe(1_420);
    expect(defaultMoveCents(0)).toBe(0);
    expect(defaultMoveCents(-744)).toBe(0);
  });

  it('Moving more than available is rejected', () => {
    expect(moveError(1_421, 1_420)).toBe('Only $14.20 is available to move.');
    expect(moveError(1, 0)).toBe('Only $0.00 is available to move.');
    expect(moveError(1, -744)).toBe('Only $0.00 is available to move.');
  });

  it('allows the whole amount, part of it, or nothing', () => {
    expect(moveError(1_420, 1_420)).toBeUndefined();
    expect(moveError(1_385, 1_420)).toBeUndefined();
    expect(moveError(0, 1_420)).toBeUndefined();
    expect(moveError(0, -744)).toBeUndefined();
  });

  it('rejects a negative or fractional amount', () => {
    expect(moveError(-1, 1_420)).toBe('Enter an amount of $0.00 or more.');
    expect(() => moveError(1.5, 1_420)).toThrow(RangeError);
  });
});

describe('P3-08: what can be recorded for a week', () => {
  const later = (week: Week, movedCents: number): MoneyMoveItem => ({
    week,
    bucket: 'reinvest_weekly',
    movedCents,
  });

  it('allows up to what is available, and no more', () => {
    const result = month(moved);

    expect(moveRefusal(result, 3, 'reinvest_weekly', 1_420)).toBeUndefined();
    expect(moveRefusal(result, 3, 'reinvest_weekly', 0)).toBeUndefined();
    expect(moveRefusal(result, 3, 'reinvest_weekly', 1_421)).toBe(
      'Only $14.20 is available to move.',
    );
    expect(moveRefusal(result, 3, 'reinvest_weekly', -1)).toBe('Enter an amount of $0.00 or more.');
  });

  it('refuses money that a later week has already moved', () => {
    // Week 4 gets nothing new, so all it moved came through week 3.
    const result = month([...moved, later(4, 1_000)]);

    expect(moveRefusal(result, 3, 'reinvest_weekly', 420)).toBeUndefined();
    expect(moveRefusal(result, 3, 'reinvest_weekly', 421)).toBe(
      'Week 4 already moved some of this money. Uncheck it first, or enter $4.20 or less.',
    );
    // Another bucket's later move changes nothing.
    expect(moveRefusal(result, 3, 'savings', 7_176)).toBeUndefined();
  });

  it('lets a checked-off move be kept or lowered, whatever later weeks moved', () => {
    const result = month([...moved, later(3, 1_000), later(4, 420)]);

    expect(moveRefusal(result, 3, 'reinvest_weekly', 1_000)).toBeUndefined();
    expect(moveRefusal(result, 3, 'reinvest_weekly', 200)).toBeUndefined();
    expect(moveRefusal(result, 3, 'reinvest_weekly', 1_001)).toBe(
      'Week 4 already moved some of this money. Uncheck it first, or enter $10.00 or less.',
    );
  });

  it('offers $0 when a later week has moved more than there is', () => {
    const result = month([later(4, 900_000)]);

    expect(moveRefusal(result, 1, 'reinvest_weekly', 1)).toBe(
      'Week 4 already moved some of this money. Uncheck it first, or enter $0.00 or less.',
    );
    expect(moveRefusal(result, 1, 'reinvest_weekly', 0)).toBeUndefined();
  });

  it('names the later week with the least to spare', () => {
    const result = month([...moved, later(3, 0), later(4, 1_420)]);

    expect(moveRefusal(result, 2, 'savings', 17_200)).toBeUndefined();
    expect(moveRefusal(result, 1, 'reinvest_weekly', 21_552)).toBe(
      'Week 4 already moved some of this money. Uncheck it first, or enter $215.51 or less.',
    );
  });
});

describe('P3-08: money move input', () => {
  const key = { ym: '2026-11', week: 3, bucket: 'checking' };

  it('names a month, a week from 1 to 5 and a bucket', () => {
    expect(moveKeyInput.safeParse(key).success).toBe(true);
    const wrongMonths = ['2026-13', '2026-111', '12026-11'].map((ym) => ({ ym }));
    for (const wrong of [...wrongMonths, { week: 0 }, { week: 6 }, { bucket: 'cash' }]) {
      expect(moveKeyInput.safeParse({ ...key, ...wrong }).success).toBe(false);
    }
  });

  it('takes a different amount in whole cents, or none', () => {
    expect(checkOffMoveInput.safeParse(key).success).toBe(true);
    expect(checkOffMoveInput.safeParse({ ...key, movedCents: 0 }).success).toBe(true);
    for (const movedCents of [-1, 1.5, null]) {
      expect(checkOffMoveInput.safeParse({ ...key, movedCents }).success).toBe(false);
    }
  });

  it('takes a suggestion only for a reinvest bucket', () => {
    for (const bucket of ['reinvest_weekly', 'reinvest_monthly']) {
      expect(applyMoveSuggestionInput.safeParse({ ...key, bucket }).success).toBe(true);
    }
    for (const bucket of ['savings', 'checking']) {
      expect(applyMoveSuggestionInput.safeParse({ ...key, bucket }).success).toBe(false);
    }
  });
});
