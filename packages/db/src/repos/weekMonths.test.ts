import { SPLIT_PRESETS, type SplitSet } from '@withinmeans/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Conflict, InvalidInput } from '../context.js';
import { clearAll, seedHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { bills } from './bills.js';
import { dividendPayments } from './dividendPayments.js';
import { moneyMoves } from './moneyMoves.js';
import { openMonth } from './openMonth.js';
import { otherIncome } from './otherIncome.js';
import { paychecks } from './paychecks.js';
import { paySchedules } from './paySchedules.js';
import { splitSettings } from './splitSettings.js';

let t: TestDb;
let A: Seeded;

const at = new Date('2026-12-07T12:00:00Z');
const balanced = SPLIT_PRESETS[0]?.splits as SplitSet;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  await clearAll(t.db);
  A = await seedHousehold(t.db, 'A');
});

const bill = (dueDate: string) => ({
  name: 'One-off',
  amountCents: 500,
  dueDate,
  categoryId: A.categoryId,
  paid: false,
});
const income = (date: string) => ({
  date,
  source: 'Sale',
  type: 'sale' as const,
  amountCents: 700,
});
const dividend = (date: string) => ({
  ticker: A.holdingTicker,
  date,
  amountCents: 100_000,
  today: '2027-01-31',
});
const close = (ym: string) =>
  t.db
    .updateTable('months')
    .set({ status: 'closed', closed_at: at })
    .where('household_id', '=', A.householdId)
    .where('ym', '=', ym)
    .execute();

describe('P4-09 dated money belongs to its week’s month', () => {
  it('puts a one-time bill dated Nov 30 in December', async () => {
    expect((await bills.create(t.db, A.ctx(), bill('2026-11-30'))).ym).toBe('2026-12');
    expect((await bills.create(t.db, A.ctx(), bill('2026-11-29'))).ym).toBe('2026-11');
  });

  it('lets a one-time bill move within its month’s weeks, and no further', async () => {
    const { id } = await bills.create(t.db, A.ctx(), bill('2026-12-05'));

    await bills.update(t.db, A.ctx(), id, bill('2026-11-30'));
    await expect(bills.update(t.db, A.ctx(), id, bill('2026-12-28'))).rejects.toThrow(InvalidInput);
  });

  it('lists one-time income dated Nov 30 in December, not November', async () => {
    const { id } = await otherIncome.create(t.db, A.ctx(), income('2026-11-30'));
    const ids = async (ym: string) =>
      (await otherIncome.listForMonth(t.db, A.ctx(), ym)).map((i) => i.id);

    expect(await ids('2026-12')).toContain(id);
    expect(await ids('2026-11')).not.toContain(id);
  });

  it('expects a Nov 30 payday in December', async () => {
    const schedule = await paySchedules.create(t.db, A.ctx(), {
      name: 'Mondays',
      frequency: 'weekly',
      anchorDate: '2026-11-02',
      usualCents: 100,
    });
    await openMonth(t.db, A.ctx(), '2026-12', at);

    const december = await paychecks.listForMonth(t.db, A.ctx(), '2026-12');

    expect(
      december.filter((p) => p.schedule_id === schedule.id).map((p) => p.expected_date),
    ).toEqual(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21']);
  });

  it('refuses an entry dated Nov 30 once December is closed', async () => {
    await openMonth(t.db, A.ctx(), '2026-12', at);
    await close('2026-12');

    await expect(bills.create(t.db, A.ctx(), bill('2026-11-30'))).rejects.toThrow(Conflict);
    await expect(otherIncome.create(t.db, A.ctx(), income('2026-11-30'))).rejects.toThrow(Conflict);
    await expect(dividendPayments.add(t.db, A.ctx(), dividend('2026-11-30'))).rejects.toThrow(
      Conflict,
    );
  });

  it('takes an entry dated Nov 30 when only November is closed', async () => {
    await close('2026-11');

    await expect(otherIncome.create(t.db, A.ctx(), income('2026-11-29'))).rejects.toThrow(Conflict);
    await otherIncome.create(t.db, A.ctx(), income('2026-11-30'));
  });
});

describe('P4-09 money moves in a five-week month', () => {
  beforeEach(async () => {
    await splitSettings.saveFrom(t.db, A.ctx(), { effectiveYm: '2026-12', splits: balanced });
    await openMonth(t.db, A.ctx(), '2026-12', at);
    await openMonth(t.db, A.ctx(), '2027-01', at);
  });

  const move = (ym: string, week: 1 | 5) => ({ ym, week, bucket: 'checking' as const, at });

  it('checks off week 5 of January 2027', async () => {
    await dividendPayments.add(t.db, A.ctx(), dividend('2027-01-29'));

    const done = await moneyMoves.checkOff(t.db, A.ctx(), move('2027-01', 5));

    expect(done.week).toBe(5);
    expect(Number(done.moved_cents)).toBeGreaterThan(0);
  });

  it('has no week 5 in December', async () => {
    await dividendPayments.add(t.db, A.ctx(), dividend('2026-12-01'));

    await expect(moneyMoves.checkOff(t.db, A.ctx(), move('2026-12', 5))).rejects.toThrow(
      InvalidInput,
    );
  });

  it('moves a Nov 30 dividend’s money in December week 1', async () => {
    await dividendPayments.add(t.db, A.ctx(), dividend('2026-11-30'));

    const done = await moneyMoves.checkOff(t.db, A.ctx(), move('2026-12', 1));

    expect(Number(done.moved_cents)).toBeGreaterThan(0);
  });
});
