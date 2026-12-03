import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Conflict, Forbidden, InvalidInput, NotFound } from '../context.js';
import { clearAll, seedHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { dividendPayments, type DividendWeek, type NewDividend } from './dividendPayments.js';
import { holdings } from './holdings.js';

let t: TestDb;
let A: Seeded;

const TODAY = '2026-11-18';

const hold = (ticker: string, payFrequency: 'daily' | 'weekly' | 'monthly' | 'none') =>
  holdings.add(t.db, A.ctx(), {
    ticker,
    payFrequency,
    sharesMicro: 1_000_000,
    priceCents: 100,
    today: TODAY,
  });

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  await clearAll(t.db);
  A = await seedHousehold(t.db, 'A');
  await t.db.deleteFrom('dividend_payments').execute();
  await hold('STRC', 'daily');
});

const payment = (over: Partial<NewDividend> = {}): NewDividend => ({
  ticker: 'strc',
  date: TODAY,
  amountCents: 409,
  today: TODAY,
  ...over,
});

const grid = (over: Partial<DividendWeek> = {}): DividendWeek => ({
  ticker: 'STRC',
  weekOf: '2026-11-16',
  amounts: [410, 416, 409, null, null],
  today: TODAY,
  ...over,
});

const add = (over: Partial<NewDividend> = {}) => dividendPayments.add(t.db, A.ctx(), payment(over));
const save = (over: Partial<DividendWeek> = {}) =>
  dividendPayments.saveWeek(t.db, A.ctx(), grid(over));
const all = () => dividendPayments.list(t.db, A.ctx());
/** "TICKER date cents", oldest first. */
const lines = async () =>
  (await all()).map((p) => `${p.ticker} ${p.date} ${p.amount_cents}`).sort();

const closeMonth = (ym: string, status: 'closed' = 'closed') =>
  t.db
    .insertInto('months')
    .values({
      household_id: A.householdId,
      ym,
      status,
      started_at: new Date(`${ym}-01T12:00:00Z`),
      closed_at: new Date(`${ym}-28T12:00:00Z`),
    })
    .onConflict((oc) => oc.columns(['household_id', 'ym']).doUpdateSet({ status }))
    .execute();

describe('P3-03 a single payment', () => {
  it('keeps it with the ticker upper case', async () => {
    const row = await add();

    expect(await all()).toEqual([row]);
    expect(row).toMatchObject({ ticker: 'STRC', date: TODAY, amount_cents: 409 });
  });

  it.each([
    ['daily', 'weekly'],
    ['weekly', 'weekly'],
    ['monthly', 'monthly'],
  ] as const)('a %s payer’s payment counts as %s income', async (pays, incomeType) => {
    await hold('PAYS', pays);

    expect((await add({ ticker: 'PAYS' })).income_type).toBe(incomeType);
  });

  it('keeps its income type when the holding is removed', async () => {
    await add();
    const strc = (await holdings.list(t.db, A.ctx())).find((h) => h.ticker === 'STRC');

    await holdings.remove(t.db, A.ctx(), strc?.id ?? '');

    expect(await all()).toMatchObject([{ income_type: 'weekly' }]);
  });

  it('refuses a ticker that is not held', async () => {
    await expect(add({ ticker: 'NONE' })).rejects.toThrow(NotFound);
  });

  it('refuses a holding that pays no dividends', async () => {
    await hold('AMD', 'none');

    await expect(add({ ticker: 'AMD' })).rejects.toThrow(InvalidInput);
  });

  it.each([
    { amountCents: 0 },
    { amountCents: 1.5 },
    { amountCents: 1_000_000_001 },
    { date: '2026-02-30' },
    { date: '2026-11-19' },
    { ticker: 'AB1' },
  ])('refuses %o', async (over) => {
    await expect(add(over)).rejects.toThrow(InvalidInput);
    expect(await all()).toEqual([]);
  });

  it('refuses a closed month, to add or to remove', async () => {
    const { id } = await add();
    await closeMonth('2026-11');

    await expect(add()).rejects.toThrow(Conflict);
    await expect(dividendPayments.remove(t.db, A.ctx(), id)).rejects.toThrow(Conflict);
    expect(await all()).toHaveLength(1);
  });

  it('removes a payment, but not an unknown one or for a view-only member', async () => {
    const { id } = await add();

    await expect(dividendPayments.remove(t.db, A.ctx(), A.holdingId)).rejects.toThrow(NotFound);
    await expect(dividendPayments.remove(t.db, A.ctx('view'), id)).rejects.toThrow(Forbidden);
    await dividendPayments.remove(t.db, A.ctx(), id);
    expect(await all()).toEqual([]);
  });
});

describe('P3-03 the week grid', () => {
  it('logs each filled day as weekly income', async () => {
    await save();

    expect(await lines()).toEqual([
      'STRC 2026-11-16 410',
      'STRC 2026-11-17 416',
      'STRC 2026-11-18 409',
    ]);
    expect((await all()).map((p) => p.income_type)).toEqual(['weekly', 'weekly', 'weekly']);
  });

  it('Saving a week grid replaces only that ticker’s payments in that week', async () => {
    await hold('QDTE', 'weekly');
    await add({ ticker: 'QDTE', date: '2026-11-17', amountCents: 999 });
    await add({ date: '2026-11-13', amountCents: 412 });
    await add({ date: '2026-11-15', amountCents: 5 });
    await add({ date: '2026-11-16', amountCents: 1 });
    await add({ date: '2026-11-16', amountCents: 2 });
    await add({ date: '2026-11-18', amountCents: 3 });

    await save({ amounts: [410, 416, null, null, null] });

    expect(await lines()).toEqual([
      'QDTE 2026-11-17 999',
      'STRC 2026-11-13 412',
      // The weekend before is not in the Mon–Fri grid.
      'STRC 2026-11-15 5',
      'STRC 2026-11-16 410',
      'STRC 2026-11-17 416',
    ]);
  });

  it('leaves a day that already holds the amount as it is', async () => {
    await save();
    const before = await all();

    await save();

    expect(await all()).toEqual(before);
  });

  it('clears the week when every day is blank', async () => {
    await save();

    await save({ amounts: [null, null, null, null, null] });

    expect(await all()).toEqual([]);
  });

  it.each([
    { weekOf: '2026-11-17' },
    { weekOf: 'monday' },
    { amounts: [1, 1, 1, null] },
    { amounts: [0, null, null, null, null] },
    { amounts: [1.5, null, null, null, null] },
    // Thursday has not come.
    { amounts: [null, null, null, 400, null] },
  ])('refuses %o and changes nothing', async (over) => {
    await save();

    await expect(save(over)).rejects.toThrow(InvalidInput);
    expect(await all()).toHaveLength(3);
  });

  it('is only for a daily payer that is held', async () => {
    await hold('QDTE', 'weekly');

    await expect(save({ ticker: 'QDTE' })).rejects.toThrow(InvalidInput);
    await expect(save({ ticker: 'NONE' })).rejects.toThrow(NotFound);
  });

  it('across a closed month: its days must be left as they are', async () => {
    const straddling = { weekOf: '2026-09-28', today: TODAY };
    await save({ ...straddling, amounts: [100, null, null, 300, null] });
    await closeMonth('2026-09');

    // Monday Sep 28 unchanged, Thursday Oct 1 changed.
    await save({ ...straddling, amounts: [100, null, null, 301, null] });
    expect(await lines()).toEqual(['STRC 2026-09-28 100', 'STRC 2026-10-01 301']);

    await expect(save({ ...straddling, amounts: [101, null, null, 302, null] })).rejects.toThrow(
      Conflict,
    );
    await expect(save({ ...straddling, amounts: [null, null, null, 301, null] })).rejects.toThrow(
      Conflict,
    );
    expect(await lines()).toEqual(['STRC 2026-09-28 100', 'STRC 2026-10-01 301']);
  });
});
