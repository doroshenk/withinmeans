import { SPLIT_PRESETS, splitsFor, type SplitSet } from '@withinmeans/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Conflict, Forbidden, InvalidInput } from '../context.js';
import { clearAll, seedHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { splitSettings } from './splitSettings.js';

let t: TestDb;
let A: Seeded;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  await clearAll(t.db);
  A = await seedHousehold(t.db, 'A');
  await t.db.deleteFrom('split_settings').execute();
});

const balanced = SPLIT_PRESETS[0]?.splits as SplitSet;
const before: SplitSet = {
  ...balanced,
  weekly: {
    savings: 0,
    checking: 30,
    reinvest_weekly: 70,
    reinvest_monthly: 0,
    reinvest_quarterly: 0,
  },
};

const save = (effectiveYm: string, splits: SplitSet = balanced) =>
  splitSettings.saveFrom(t.db, A.ctx(), { effectiveYm, splits });

const items = async () =>
  (await splitSettings.list(t.db, A.ctx())).map((row) => ({
    effectiveYm: row.effective_ym,
    incomeType: row.income_type,
    split: {
      savings: row.savings_pct,
      checking: row.checking_pct,
      reinvest_weekly: row.reinvest_weekly_pct,
      reinvest_monthly: row.reinvest_monthly_pct,
      reinvest_quarterly: row.reinvest_quarterly_pct ?? 0,
    },
  }));
const months = async () => [...new Set((await items()).map((row) => row.effectiveYm))].sort();

describe('P3-05 saving splits', () => {
  it('keeps one row for each income type', async () => {
    await save('2026-11');

    expect(await items()).toHaveLength(4); // F-04: four income types
    for (const type of ['options', 'weekly', 'monthly'] as const) {
      expect(splitsFor(await items(), '2026-11', type)).toEqual(balanced[type]);
    }
  });

  it('T13: a later save leaves earlier months their own splits', async () => {
    await save('2025-01', before);
    await save('2025-07');

    expect(splitsFor(await items(), '2025-06', 'weekly')?.checking).toBe(30);
    expect(splitsFor(await items(), '2025-07', 'weekly')?.checking).toBe(25);
    expect(await months()).toEqual(['2025-01', '2025-07']);
  });

  it('saving the same month again replaces its rows', async () => {
    await save('2026-11', before);
    await save('2026-11');

    expect(await items()).toHaveLength(4); // F-04: four income types
    expect(splitsFor(await items(), '2026-11', 'weekly')?.checking).toBe(25);
  });

  it('applying from a month replaces what was saved for later months', async () => {
    await save('2026-09', before);
    await save('2026-12', before);

    await save('2026-11');

    expect(await months()).toEqual(['2026-09', '2026-11']);
    expect(splitsFor(await items(), '2026-12', 'weekly')?.checking).toBe(25);
  });

  it('cannot change a closed month', async () => {
    await save('2026-09', before);
    await t.db
      .updateTable('months')
      .set({ status: 'closed', closed_at: new Date() })
      .where('household_id', '=', A.householdId)
      .where('ym', '=', '2026-11')
      .execute();

    await expect(save('2026-11')).rejects.toThrow(Conflict);
    expect(await months()).toEqual(['2026-09']);
    await save('2026-12');
    expect(await months()).toEqual(['2026-09', '2026-12']);
  });

  it.each([
    {
      ...balanced,
      weekly: {
        savings: 0,
        checking: 25,
        reinvest_weekly: 74,
        reinvest_monthly: 0,
        reinvest_quarterly: 0,
      },
    },
    {
      ...balanced,
      options: {
        savings: 101,
        checking: -1,
        reinvest_weekly: 0,
        reinvest_monthly: 0,
        reinvest_quarterly: 0,
      },
    },
    {
      ...balanced,
      monthly: {
        savings: 0.5,
        checking: 99.5,
        reinvest_weekly: 0,
        reinvest_monthly: 0,
        reinvest_quarterly: 0,
      },
    },
  ])('refuses %o and changes nothing', async (bad) => {
    await save('2026-09', before);

    await expect(save('2026-11', bad)).rejects.toThrow(InvalidInput);
    expect(await months()).toEqual(['2026-09']);
  });

  it('refuses a month that is not one, and view-only members', async () => {
    await expect(save('2026-13')).rejects.toThrow(InvalidInput);
    await expect(
      splitSettings.saveFrom(t.db, A.ctx('view'), { effectiveYm: '2026-11', splits: balanced }),
    ).rejects.toThrow(Forbidden);
  });
});

describe('P3-05 starting splits', () => {
  const start = () =>
    splitSettings.saveStarting(t.db, A.ctx(), { effectiveYm: '2026-11', splits: balanced });

  it('are saved when there are none', async () => {
    await start();

    expect(await months()).toEqual(['2026-11']);
    expect(await items()).toHaveLength(4); // F-04: four income types
  });

  it('never overwrite splits that are there', async () => {
    await save('2026-09', before);

    await expect(start()).rejects.toThrow(Conflict);
    expect(await months()).toEqual(['2026-09']);
  });
});
