/** F-04: quarterly dividends and the reinvest quarterly bucket, on the migrated schema. */
import { SPLIT_PRESETS, splitsFor, type SplitSet } from '@withinmeans/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { clearAll, seedHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { dividendPayments } from './dividendPayments.js';
import { holdings } from './holdings.js';
import { householdExport } from './householdExport.js';
import { splitSettingItem, splitSettings } from './splitSettings.js';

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

const TODAY = '2026-11-18';
const balanced = SPLIT_PRESETS[0]?.splits as SplitSet;

/** A split row written as the API did before F-04, as it may for a few minutes of a deploy. */
const oldRow = (
  incomeType: 'options' | 'weekly' | 'monthly',
  pcts: [number, number, number, number],
) =>
  t.db
    .insertInto('split_settings')
    .values({
      household_id: A.householdId,
      effective_ym: '2026-01',
      income_type: incomeType,
      savings_pct: pcts[0],
      checking_pct: pcts[1],
      reinvest_weekly_pct: pcts[2],
      reinvest_monthly_pct: pcts[3],
    })
    .execute();

describe('F-04 quarterly payers', () => {
  it('a holding can pay quarterly, and its payments are logged as quarterly income', async () => {
    await holdings.add(t.db, A.ctx(), {
      ticker: 'KO',
      payFrequency: 'quarterly',
      sharesMicro: 10_000_000,
      priceCents: 6_000,
      today: TODAY,
    });

    const paid = await dividendPayments.add(t.db, A.ctx(), {
      ticker: 'KO',
      date: '2026-11-16',
      amountCents: 4_850,
      today: TODAY,
    });

    expect(paid.income_type).toBe('quarterly');
  });
});

describe('F-04 the reinvest quarterly bucket', () => {
  it('a money move and a carry-in can be for reinvest quarterly', async () => {
    await t.db
      .insertInto('money_moves')
      .values({
        household_id: A.householdId,
        ym: '2026-11',
        week: 3,
        bucket: 'reinvest_quarterly',
        moved_cents: 1_000,
        done_at: new Date('2026-11-18T12:00:00Z'),
      })
      .execute();
    await t.db
      .insertInto('carry_ins')
      .values({
        household_id: A.householdId,
        ym: '2026-12',
        bucket: 'reinvest_quarterly',
        amount_cents: 500,
      })
      .execute();

    const saved = (table: 'money_moves' | 'carry_ins') =>
      t.db
        .selectFrom(table)
        .select('bucket')
        .where('household_id', '=', A.householdId)
        .where('bucket', '=', 'reinvest_quarterly')
        .execute();
    expect(await saved('money_moves')).toHaveLength(1);
    expect(await saved('carry_ins')).toHaveLength(1);
  });
});

describe('F-04 splits with a fifth percentage', () => {
  it('saves and reads back quarterly splits and the fifth percentage', async () => {
    const splits: SplitSet = {
      ...balanced,
      options: {
        savings: 40,
        checking: 20,
        reinvest_weekly: 20,
        reinvest_monthly: 10,
        reinvest_quarterly: 10,
      },
      quarterly: {
        savings: 10,
        checking: 0,
        reinvest_weekly: 0,
        reinvest_monthly: 0,
        reinvest_quarterly: 90,
      },
    };

    await splitSettings.saveFrom(t.db, A.ctx(), { effectiveYm: '2026-11', splits });
    const items = (await splitSettings.list(t.db, A.ctx())).map(splitSettingItem);

    expect(items).toHaveLength(4);
    expect(splitsFor(items, '2026-11', 'options')?.reinvest_quarterly).toBe(10);
    expect(splitsFor(items, '2026-11', 'quarterly')).toEqual(splits.quarterly);
  });

  it('a row saved without the fifth percentage still saves, and reads it as 0', async () => {
    await oldRow('options', [40, 20, 20, 20]);

    const rows = await splitSettings.list(t.db, A.ctx());

    expect(rows.map((row) => row.reinvest_quarterly_pct)).toEqual([null]);
    expect(rows.map((row) => splitSettingItem(row).split.reinvest_quarterly)).toEqual([0]);
  });

  it('the five percentages must still total 100, in the database too', async () => {
    const insert = (rq: number) =>
      t.db
        .insertInto('split_settings')
        .values({
          household_id: A.householdId,
          effective_ym: '2026-02',
          income_type: 'quarterly',
          savings_pct: 0,
          checking_pct: 0,
          reinvest_weekly_pct: 0,
          reinvest_monthly_pct: 0,
          reinvest_quarterly_pct: rq,
        })
        .execute();

    await expect(insert(90)).rejects.toThrow();
    await expect(insert(101)).rejects.toThrow();
    await expect(insert(100)).resolves.toBeDefined();
  });

  it('the export includes the fifth percentage', async () => {
    await splitSettings.saveFrom(t.db, A.ctx(), {
      effectiveYm: '2026-11',
      splits: { ...balanced },
    });

    const tables = await householdExport.read(t.db, A.ctx());

    expect(tables.split_settings?.[0]).toHaveProperty('reinvest_quarterly_pct');
  });
});
