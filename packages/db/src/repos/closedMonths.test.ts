import { PostgresQueryCompiler, type KyselyPlugin } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Conflict, NotFound } from '../context.js';
import { clearAll, seedHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { bills } from './bills.js';
import { carryIns } from './carryIns.js';
import { categories } from './categories.js';
import { dividendPayments } from './dividendPayments.js';
import { months } from './months.js';
import { paySchedules } from './paySchedules.js';
import { recurringBills } from './recurringBills.js';
import { splitSettings } from './splitSettings.js';
import { startMonth } from './startMonth.js';

let t: TestDb;
let A: Seeded;

const AT = new Date('2026-11-30T12:00:00Z');
const LATER = new Date('2027-01-05T12:00:00Z');
const all = {
  savings: 100,
  checking: 0,
  reinvest_weekly: 0,
  reinvest_monthly: 0,
  reinvest_quarterly: 0,
};
const splits = { options: all, weekly: all, monthly: all, quarterly: all };

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});

/** A's November: open, all to savings, with $10.00 of dividends on the 17th. */
beforeEach(async () => {
  await clearAll(t.db);
  A = await seedHousehold(t.db, 'A');
  for (const table of [
    'split_settings',
    'dividend_payments',
    'option_trades',
    'carry_ins',
    'money_moves',
  ] as const) {
    await t.db.deleteFrom(table).where('household_id', '=', A.householdId).execute();
  }
  await splitSettings.saveStarting(t.db, A.ctx(), { effectiveYm: '2026-11', splits });
  await dividend('2026-11-17', 1_000);
});

const dividend = (date: string, amountCents: number) =>
  dividendPayments.add(t.db, A.ctx(), {
    ticker: A.holdingTicker,
    date,
    amountCents,
    today: '2027-01-05',
  });

const start = (from: string, today: string) =>
  startMonth(t.db, A.ctx(), { from, bills: [], paychecks: [], today, at: AT });

const savingsInto = async (ym: string) =>
  (await carryIns.list(t.db, A.ctx(), ym)).find((c) => c.bucket === 'savings')?.amount_cents;

const state = async (ym: string) => {
  const month = await months.get(t.db, A.ctx(), ym);
  return [month?.status, month?.closed_at];
};

describe('P4-07 Unlock and Lock (spec §5.11)', () => {
  beforeEach(async () => {
    await start('2026-11', '2026-11-30');
  });

  it('Unlock opens a closed month for edits, and Lock closes it again', async () => {
    await expect(dividend('2026-11-18', 1)).rejects.toBeInstanceOf(Conflict);

    await months.unlock(t.db, A.ctx(), '2026-11');
    // Still carries the day it was closed: that is what says it was unlocked.
    expect(await state('2026-11')).toEqual(['open', AT]);
    await dividend('2026-11-18', 1);
    await months.lock(t.db, A.ctx(), '2026-11', LATER);

    expect(await state('2026-11')).toEqual(['closed', LATER]);
    await expect(dividend('2026-11-19', 1)).rejects.toBeInstanceOf(Conflict);
  });

  it("editing an unlocked month and locking it updates the next month's CarryIn", async () => {
    expect(await savingsInto('2026-12')).toBe(1_000);

    await months.unlock(t.db, A.ctx(), '2026-11');
    await dividend('2026-11-18', 500);
    await months.lock(t.db, A.ctx(), '2026-11', LATER);

    expect(await savingsInto('2026-12')).toBe(1_500);
  });

  it('carries the change on through later months already closed', async () => {
    await start('2026-12', '2026-12-28');
    expect(await savingsInto('2027-01')).toBe(1_000);

    await months.unlock(t.db, A.ctx(), '2026-11');
    await dividend('2026-11-18', 500);
    await months.lock(t.db, A.ctx(), '2026-11', LATER);

    expect(await savingsInto('2026-12')).toBe(1_500);
    expect(await savingsInto('2027-01')).toBe(1_500);
  });

  it.each([
    ['Unlock a month that is not closed', () => months.unlock(t.db, A.ctx(), '2026-12')],
    ['Lock a month that was never closed', () => months.lock(t.db, A.ctx(), '2026-12', LATER)],
    ['Lock a month already locked', () => months.lock(t.db, A.ctx(), '2026-11', LATER)],
  ])('refuses to %s', async (_what, attempt) => {
    await expect(attempt()).rejects.toBeInstanceOf(Conflict);
  });

  it('does not know a month never started', async () => {
    await expect(months.unlock(t.db, A.ctx(), '2027-05')).rejects.toBeInstanceOf(NotFound);
    await expect(months.lock(t.db, A.ctx(), '2027-05', LATER)).rejects.toBeInstanceOf(NotFound);
  });
});

describe('P4-07 nothing new lands in an unlocked month', () => {
  beforeEach(async () => {
    await start('2026-11', '2026-11-30');
    await months.unlock(t.db, A.ctx(), '2026-11');
  });

  const november = async (table: 'bills' | 'paychecks') => {
    const rows = await t.db
      .selectFrom(table)
      .selectAll()
      .where('household_id', '=', A.householdId)
      .orderBy('id')
      .execute();
    return table === 'bills'
      ? rows.filter((r) => 'ym' in r && r.ym === '2026-11')
      : rows.filter((r) => 'expected_date' in r && r.expected_date < '2026-11-30');
  };

  it('a new pay schedule adds no paychecks to it', async () => {
    const before = await november('paychecks');

    await paySchedules.create(t.db, A.ctx(), {
      name: 'New job',
      frequency: 'weekly',
      anchorDate: '2026-11-06',
      usualCents: 100,
    });

    expect(await november('paychecks')).toEqual(before);
  });

  it('a new recurring bill that starts then adds no bill to it', async () => {
    const before = await november('bills');

    await recurringBills.create(t.db, A.ctx(), {
      name: 'Alarm',
      estimateCents: 100,
      dueDay: 3,
      categoryId: A.categoryId,
      autopay: false,
      startYm: '2026-11',
    });

    expect(await november('bills')).toEqual(before);
  });
});

describe('P4-07 closed months keep their splits and categories', () => {
  beforeEach(async () => {
    // Paid, so that Start leaves November's bill where it is.
    await t.db
      .updateTable('bills')
      .set({ paid_at: AT })
      .where('household_id', '=', A.householdId)
      .where('ym', '=', '2026-11')
      .execute();
    await start('2026-11', '2026-11-30');
  });

  it('refuses splits that would reach back past a closed month', async () => {
    await start('2026-12', '2026-12-28');
    await months.unlock(t.db, A.ctx(), '2026-11');

    await expect(
      splitSettings.saveFrom(t.db, A.ctx(), { effectiveYm: '2026-11', splits }),
    ).rejects.toBeInstanceOf(Conflict);
  });

  it('deleting a category moves open bills and leaves closed months showing the old one', async () => {
    const used = await t.db
      .selectFrom('bills')
      .select('ym')
      .where('household_id', '=', A.householdId)
      .where('category_id', '=', A.categoryId)
      .execute();
    expect(used.map((b) => b.ym)).toContain('2026-11');
    const old = (await categories.list(t.db, A.ctx())).find((c) => c.id === A.categoryId);
    const other = await categories.create(t.db, A.ctx(), { name: 'Other', colorIndex: 1 });

    await categories.remove(t.db, A.ctx(), A.categoryId, other.id);

    const after = await t.db
      .selectFrom('bills')
      .select(['ym', 'category_id'])
      .where('household_id', '=', A.householdId)
      .execute();
    expect(after.filter((b) => b.ym === '2026-11').map((b) => b.category_id)).toContain(
      A.categoryId,
    );
    expect(after.filter((b) => b.ym === '2026-12').map((b) => b.category_id)).not.toContain(
      A.categoryId,
    );
    expect((await categories.list(t.db, A.ctx())).map((c) => c.name)).toEqual(['Other']);
    const kept = (await categories.list(t.db, A.ctx(), { includeArchived: true })).find(
      (c) => c.id === A.categoryId,
    );
    expect(kept?.name).toBe(old?.name);
    // Nothing new can be put in it.
    await expect(
      bills.create(t.db, A.ctx(), {
        name: 'Tires',
        amountCents: 100,
        dueDate: '2026-12-03',
        categoryId: A.categoryId,
        paid: false,
      }),
    ).rejects.toBeInstanceOf(NotFound);
    await expect(
      recurringBills.create(t.db, A.ctx(), {
        name: 'Alarm',
        estimateCents: 100,
        dueDay: 3,
        categoryId: A.categoryId,
        autopay: false,
        startYm: '2026-12',
      }),
    ).rejects.toBeInstanceOf(NotFound);
    // Its name is free again, and it cannot be deleted twice.
    await categories.create(t.db, A.ctx(), { name: old?.name ?? '', colorIndex: 0 });
    await expect(categories.remove(t.db, A.ctx(), A.categoryId, other.id)).rejects.toBeInstanceOf(
      NotFound,
    );
  });
});

describe('P4-07 review findings', () => {
  beforeEach(async () => {
    // Paid, so that Start leaves November's bill where it is.
    await t.db
      .updateTable('bills')
      .set({ paid_at: AT })
      .where('household_id', '=', A.householdId)
      .where('ym', '=', '2026-11')
      .execute();
    await start('2026-11', '2026-11-30');
  });

  it('Lock locks each month whose carry-ins it rewrites, so a move there takes its turn', async () => {
    await months.unlock(t.db, A.ctx(), '2026-11');
    const lockedYms: unknown[] = [];
    const spy: KyselyPlugin = {
      transformQuery: ({ node, queryId }) => {
        const query = new PostgresQueryCompiler().compileQuery(node, queryId);
        if (query.sql.includes('from "months"') && query.sql.endsWith('for update')) {
          lockedYms.push(...query.parameters);
        }
        return node;
      },
      transformResult: ({ result }) => Promise.resolve(result),
    };

    await months.lock(t.db.withPlugin(spy), A.ctx(), '2026-11', LATER);

    expect(lockedYms).toContain('2026-12');
  });

  it('refuses first splits that would apply to a closed month', async () => {
    await t.db.deleteFrom('split_settings').where('household_id', '=', A.householdId).execute();

    await expect(
      splitSettings.saveStarting(t.db, A.ctx(), { effectiveYm: '2026-11', splits }),
    ).rejects.toBeInstanceOf(Conflict);
  });

  it('deleting a category leaves an unlocked month’s bills in it too', async () => {
    await months.unlock(t.db, A.ctx(), '2026-11');
    const ids = async () =>
      (await bills.listForMonth(t.db, A.ctx(), '2026-11')).map((b) => b.category_id);
    const before = await ids();
    expect(before).toContain(A.categoryId);
    const other = await categories.create(t.db, A.ctx(), { name: 'Other', colorIndex: 1 });

    await categories.remove(t.db, A.ctx(), A.categoryId, other.id);

    expect(await ids()).toEqual(before);
  });

  it('a deleted category cannot be renamed or recolored', async () => {
    const other = await categories.create(t.db, A.ctx(), { name: 'Other', colorIndex: 1 });
    await t.db
      .updateTable('categories')
      .set({ archived_at: LATER })
      .where('id', '=', other.id)
      .execute();

    await expect(categories.rename(t.db, A.ctx(), other.id, 'Power')).rejects.toBeInstanceOf(
      NotFound,
    );
    await expect(categories.setColor(t.db, A.ctx(), other.id, 3)).rejects.toBeInstanceOf(NotFound);
  });
});
