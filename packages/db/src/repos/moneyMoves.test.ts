import { SPLIT_PRESETS, type Bucket, type SplitSet, type Week } from '@withinmeans/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Conflict, InvalidInput, NotFound } from '../context.js';
import { clearAll, seedHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { brokerage } from './brokerage.js';
import { carryIns } from './carryIns.js';
import { holdings } from './holdings.js';
import { moneyMoves } from './moneyMoves.js';
import { shareTrades } from './shareTrades.js';
import { splitSettings } from './splitSettings.js';

let t: TestDb;
let A: Seeded;
let B: Seeded;

const balanced = SPLIT_PRESETS[0]?.splits as SplitSet;
const at = new Date('2026-11-18T12:00:00Z');
const YM = '2026-11';

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});

/** The November seed (spec §10) for A, whose month is open: one record per week and type. */
beforeEach(async () => {
  await clearAll(t.db);
  A = await seedHousehold(t.db, 'A');
  B = await seedHousehold(t.db, 'B');
  for (const table of [
    'money_moves',
    'carry_ins',
    'split_settings',
    'option_trades',
    'dividend_payments',
    'share_trades',
    'holdings',
  ] as const) {
    await t.db.deleteFrom(table).execute();
  }
  await splitSettings.saveFrom(t.db, A.ctx(), { effectiveYm: YM, splits: balanced });
  const household_id = A.householdId;
  const premiums = [
    ['2026-11-03', 53_000],
    ['2026-11-10', 43_000],
  ] as const;
  await t.db
    .insertInto('option_trades')
    .values(
      premiums.map(([open_date, premium_cents]) => ({
        household_id,
        ticker: 'AMD',
        kind: 'put' as const,
        strike_cents: 22_000,
        expiration: '2026-11-28',
        contracts: 1,
        open_date,
        premium_cents,
      })),
    )
    .execute();
  const payments = [
    ['2026-11-05', 13_434, 'weekly'],
    ['2026-11-12', 13_204, 'weekly'],
    ['2026-11-17', 1_235, 'weekly'],
    ['2026-11-03', 43_525, 'monthly'],
    ['2026-11-17', 23_920, 'monthly'],
    // Not this month's.
    ['2026-10-31', 99_999, 'weekly'],
    ['2026-12-01', 99_999, 'weekly'],
  ] as const;
  await t.db
    .insertInto('dividend_payments')
    .values(
      payments.map(([date, amount_cents, income_type]) => ({
        household_id,
        ticker: 'YMAX',
        date,
        amount_cents,
        income_type,
      })),
    )
    .execute();
  const fromOctober = [
    ['checking', 1_240],
    ['reinvest_weekly', 1_875],
    ['reinvest_monthly', 4_120],
  ] as const;
  await t.db
    .insertInto('carry_ins')
    .values(
      fromOctober.map(([bucket, amount_cents]) => ({ household_id, ym: YM, bucket, amount_cents })),
    )
    .execute();
  const held = [
    ['YMAX', 'weekly', 1_385],
    ['XDTE', 'weekly', 4_110],
    ['BTCI', 'monthly', 2_452],
    ['EGGY', 'monthly', 2_095],
    ['CONY', 'monthly', 780],
    ['JEPQ', 'monthly', 5_740],
  ] as const;
  for (const [ticker, payFrequency, priceCents] of held) {
    await holdings.add(t.db, A.ctx(), {
      ticker,
      payFrequency,
      sharesMicro: 10_000_000,
      priceCents,
      today: '2026-11-18',
    });
  }
});

const move = (week: Week, bucket: Bucket, movedCents?: number) =>
  moneyMoves.checkOff(t.db, A.ctx(), {
    ym: YM,
    week,
    bucket,
    at,
    ...(movedCents !== undefined && { movedCents }),
  });

const use = (week: Week, bucket: 'reinvest_weekly' | 'reinvest_monthly') =>
  moneyMoves.applySuggestion(t.db, A.ctx(), { ym: YM, week, bucket, at });

const uncheck = (week: Week, bucket: Bucket) =>
  moneyMoves.uncheck(t.db, A.ctx(), { ym: YM, week, bucket });

const recorded = async () =>
  (await moneyMoves.list(t.db, A.ctx())).map((m) => [m.ym, m.week, m.bucket, m.moved_cents]);

/** Weeks 1 and 2 as the design has them. */
async function weeksOneAndTwo(): Promise<void> {
  const done: readonly (readonly [Week, Bucket, number])[] = [
    [1, 'savings', 34_256],
    [1, 'checking', 23_904],
    [1, 'reinvest_weekly', 21_551],
    [1, 'reinvest_monthly', 34_213],
    [2, 'savings', 17_200],
    [2, 'checking', 11_901],
    [2, 'reinvest_weekly', 19_009],
    [2, 'reinvest_monthly', 8_805],
  ];
  for (const [week, bucket, cents] of done) await move(week, bucket, cents);
}

describe('P3-08: checking off a move', () => {
  it('T4: checking off week 3 records everything available', async () => {
    await weeksOneAndTwo();

    const savings = await move(3, 'savings');
    const checking = await move(3, 'checking');
    const weekly = await move(3, 'reinvest_weekly');
    const monthly = await move(3, 'reinvest_monthly');

    expect([savings, checking, weekly, monthly].map((m) => m.moved_cents)).toEqual([
      7_176, 5_093, 1_420, 14_025,
    ]);
    expect(savings.done_at).toEqual(at);
  });

  it('counts what was carried into the month', async () => {
    const withCarry = await move(1, 'reinvest_weekly');
    await uncheck(1, 'reinvest_weekly');
    await t.db.deleteFrom('carry_ins').execute();

    const without = await move(1, 'reinvest_weekly');

    expect(withCarry.moved_cents - without.moved_cents).toBe(1_875);
  });

  it('T7: moving $13.85 of $14.20 carries $0.35 into week 4', async () => {
    await weeksOneAndTwo();
    await move(3, 'reinvest_weekly', 1_385);

    expect((await move(4, 'reinvest_weekly')).moved_cents).toBe(35);
  });

  it('rejects moving more than is available, and records nothing', async () => {
    await weeksOneAndTwo();

    await expect(move(3, 'reinvest_weekly', 1_421)).rejects.toThrow(
      new InvalidInput('Only $14.20 is available to move.'),
    );
    expect(await recorded()).toHaveLength(8);
  });

  it('rejects an earlier week spending what a later week moved', async () => {
    await weeksOneAndTwo();
    await move(4, 'reinvest_weekly');

    await expect(move(3, 'reinvest_weekly')).rejects.toBeInstanceOf(InvalidInput);
    expect(await recorded()).toHaveLength(9);
  });

  it('rejects an amount that is not whole cents of $0 or more', async () => {
    await expect(move(1, 'savings', -1)).rejects.toBeInstanceOf(InvalidInput);
    await expect(move(1, 'savings', 1.5)).rejects.toBeInstanceOf(InvalidInput);
  });

  it('rejects a month, week or bucket that does not exist', async () => {
    await expect(
      moneyMoves.checkOff(t.db, A.ctx(), { ym: 'November', week: 1, bucket: 'savings', at }),
    ).rejects.toBeInstanceOf(InvalidInput);
    await expect(move(5 as Week, 'savings')).rejects.toBeInstanceOf(InvalidInput);
    await expect(move(1, 'cash' as Bucket)).rejects.toBeInstanceOf(InvalidInput);
  });

  it('needs splits for the month', async () => {
    await t.db.deleteFrom('split_settings').execute();

    await expect(move(1, 'savings')).rejects.toThrow(new Conflict('Set your splits first.'));
  });

  it('needs the month to be started', async () => {
    await expect(
      moneyMoves.checkOff(t.db, A.ctx(), { ym: '2026-12', week: 1, bucket: 'savings', at }),
    ).rejects.toThrow(new NotFound('Start that month first.'));
  });

  it('leaves a closed month alone', async () => {
    await move(1, 'savings');
    await t.db.updateTable('months').set({ status: 'closed' }).execute();

    await expect(move(1, 'checking')).rejects.toThrow(new Conflict('That month is closed'));
    await expect(use(1, 'reinvest_weekly')).rejects.toBeInstanceOf(Conflict);
    await expect(uncheck(1, 'savings')).rejects.toBeInstanceOf(Conflict);
    expect(await recorded()).toHaveLength(1);
  });
});

describe('P3-08: one move per month, week and bucket', () => {
  it('checking off again changes the amount, and keeps when it was done', async () => {
    const first = await move(1, 'savings');

    const again = await moneyMoves.checkOff(t.db, A.ctx(), {
      ym: YM,
      week: 1,
      bucket: 'savings',
      movedCents: 500,
      at: new Date('2026-11-19T12:00:00Z'),
    });

    expect(again.id).toBe(first.id);
    expect(again.done_at).toEqual(at);
    expect(await recorded()).toEqual([[YM, 1, 'savings', 500]]);
  });

  it('two checks at once leave one row', async () => {
    await Promise.all([move(1, 'savings'), move(1, 'savings')]);

    expect(await recorded()).toHaveLength(1);
  });

  it('two weeks at once cannot both move the same money', async () => {
    await weeksOneAndTwo();
    // Week 3's savings is also all that week 4 has.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await Promise.allSettled([move(3, 'savings'), move(4, 'savings')]);

      const rows = (await moneyMoves.list(t.db, A.ctx())).filter(
        (m) => m.bucket === 'savings' && m.week > 2,
      );
      expect(rows.reduce((sum, m) => sum + m.moved_cents, 0)).toBe(7_176);
      await t.db.deleteFrom('money_moves').where('week', '>', 2).execute();
    }
  });

  it('the database refuses a second row for (ym, week, bucket) in a household', async () => {
    const row = { ym: YM, week: 1, bucket: 'savings' as const, moved_cents: 1, done_at: at };
    const insert = (household_id: string) =>
      t.db
        .insertInto('money_moves')
        .values({ ...row, household_id })
        .execute();
    await insert(A.householdId);

    await expect(insert(A.householdId)).rejects.toMatchObject({ code: '23505' });
    // Another household has its own.
    await expect(insert(B.householdId)).resolves.toBeDefined();
  });
});

describe('P3-08: unchecking', () => {
  it('deletes the moved amount', async () => {
    await move(1, 'savings');
    await move(1, 'checking', 500);

    await uncheck(1, 'savings');

    expect(await recorded()).toEqual([[YM, 1, 'checking', 500]]);
  });

  it('does nothing for a move that is not checked off', async () => {
    await expect(uncheck(2, 'savings')).resolves.toBeUndefined();
  });
});

describe('P3-08: “Use” on a suggestion', () => {
  it('T16: sets the move amount and leaves Holding.shares unchanged', async () => {
    await weeksOneAndTwo();
    const before = await holdings.list(t.db, A.ctx());

    const weekly = await use(3, 'reinvest_weekly');
    const monthly = await use(3, 'reinvest_monthly');

    expect([weekly.moved_cents, monthly.moved_cents]).toEqual([1_385, 13_407]);
    expect(await holdings.list(t.db, A.ctx())).toEqual(before);
    expect(await shareTrades.list(t.db, A.ctx())).toEqual([]);
  });

  it('replaces an amount already entered', async () => {
    await weeksOneAndTwo();
    await move(3, 'reinvest_weekly', 100);

    expect((await use(3, 'reinvest_weekly')).moved_cents).toBe(1_385);
    expect(await recorded()).toHaveLength(9);
  });

  it('records nothing when no share is affordable', async () => {
    await t.db.updateTable('holdings').set({ price_cents: 10_000_000 }).execute();

    await expect(use(1, 'reinvest_weekly')).rejects.toThrow(
      new InvalidInput('Not enough for a share; carries over'),
    );
    expect(await recorded()).toEqual([]);
  });

  it('is only for the reinvest buckets', async () => {
    await expect(use(1, 'savings' as 'reinvest_weekly')).rejects.toBeInstanceOf(InvalidInput);
  });
});

describe('P3-08: reinvest moves go into the brokerage cash', () => {
  const cash = async () => (await brokerage.get(t.db, A.ctx())).cashCents;

  it('adds reinvest moves, and takes them out again when unchecked', async () => {
    await move(1, 'savings');
    await move(1, 'checking');
    expect(await cash()).toBe(0);

    await move(1, 'reinvest_weekly', 1_000);
    await move(1, 'reinvest_monthly', 2_000);
    expect(await cash()).toBe(3_000);

    await uncheck(1, 'reinvest_weekly');
    expect(await cash()).toBe(2_000);
  });

  it('a changed amount counts only if the move was checked off after the cash was entered', async () => {
    await move(1, 'reinvest_weekly', 1_000);
    await brokerage.setCash(t.db, A.ctx(), 5_000, '2026-11-18');
    await move(1, 'reinvest_monthly', 2_000);

    await move(1, 'reinvest_weekly', 1_500);
    await move(1, 'reinvest_monthly', 2_500);

    expect(await cash()).toBe(7_500);
  });

  it('leaves out moves recorded before the cash was entered', async () => {
    await move(1, 'reinvest_weekly', 1_000);
    await brokerage.setCash(t.db, A.ctx(), 5_000, '2026-11-18');
    await move(1, 'reinvest_monthly', 2_000);

    expect(await cash()).toBe(7_000);
  });
});

describe('P3-08: carry-ins', () => {
  it('lists what a month starts with', async () => {
    const rows = await carryIns.list(t.db, A.ctx(), YM);

    expect(rows.map((r) => [r.bucket, r.amount_cents])).toEqual([
      ['checking', 1_240],
      ['reinvest_monthly', 4_120],
      ['reinvest_weekly', 1_875],
    ]);
    expect(await carryIns.list(t.db, A.ctx(), '2026-12')).toEqual([]);
  });
});
