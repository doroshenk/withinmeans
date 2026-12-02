import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Conflict, Forbidden, InvalidInput, NotFound } from '../context.js';
import { clearAll, seedHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { holdings, type NewHolding } from './holdings.js';

let t: TestDb;
let A: Seeded;
let B: Seeded;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  await clearAll(t.db);
  A = await seedHousehold(t.db, 'A');
  B = await seedHousehold(t.db, 'B');
});

const TODAY = '2026-11-18';

const newHolding = (over: Partial<NewHolding> = {}): NewHolding => ({
  ticker: 'CONY',
  payFrequency: 'monthly',
  sharesMicro: 260_000_000,
  priceCents: 780,
  today: TODAY,
  ...over,
});

const find = async (ticker: string) =>
  (await holdings.list(t.db, A.ctx())).find((h) => h.ticker === ticker);

describe('P3-01 holdings schema', () => {
  it('has the columns of spec §4, with shares in millionths and no card or account number', async () => {
    const { rows } = await sql<{ table_name: string; column_name: string }>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = ${t.schema} AND table_name IN ('holdings', 'share_trades')
      ORDER BY table_name, column_name`.execute(t.db);
    const columns = (table: string) =>
      rows.filter((r) => r.table_name === table).map((r) => r.column_name);

    expect(columns('holdings')).toEqual([
      'created_at',
      'household_id',
      'id',
      'pay_frequency',
      'price_cents',
      'price_updated_on',
      'shares_micro',
      'ticker',
    ]);
    expect(columns('share_trades')).toEqual([
      'created_at',
      'date',
      'household_id',
      'id',
      'price_cents',
      'shares_micro',
      'side',
      'ticker',
      'total_cents',
    ]);
  });

  it.each([
    ['a lower-case ticker', { ticker: 'cony' }],
    ['a ticker of 7 letters', { ticker: 'ABCDEFG' }],
    ['a ticker with a digit', { ticker: 'AB1' }],
    ['negative shares', { shares_micro: -1 }],
    ['more shares than are kept', { shares_micro: 1_000_000_000_001 }],
    ['a negative price', { price_cents: -1 }],
    ['an unknown way of paying', { pay_frequency: 'hourly' }],
  ])('the database refuses %s', async (_name, over) => {
    const row = {
      household_id: A.householdId,
      ticker: 'ZZZ',
      pay_frequency: 'monthly',
      shares_micro: 1,
      price_cents: 1,
      ...over,
    };

    await expect(
      t.db
        .insertInto('holdings')
        .values(row as never)
        .execute(),
    ).rejects.toThrow();
  });
});

describe('P3-01 holdings repository', () => {
  it('lists the household’s holdings by ticker, and no one else’s', async () => {
    await holdings.add(t.db, A.ctx(), newHolding({ ticker: 'CCCC' }));
    await holdings.add(t.db, A.ctx(), newHolding({ ticker: 'ABCD' }));

    const tickers = (await holdings.list(t.db, A.ctx())).map((h) => h.ticker);

    expect(tickers).toEqual(['AAAA', 'ABCD', 'CCCC']);
    expect((await holdings.list(t.db, B.ctx())).map((h) => h.ticker)).toEqual(['BBBB']);
  });

  it('Ticker is stored upper case', async () => {
    const added = await holdings.add(t.db, A.ctx(), newHolding({ ticker: ' cony ' }));

    expect(added.ticker).toBe('CONY');
    expect((await find('CONY'))?.id).toBe(added.id);
  });

  it('Shares up to 6 decimals are kept exactly', async () => {
    await holdings.add(t.db, A.ctx(), newHolding({ sharesMicro: 144_665_001 }));

    expect((await find('CONY'))?.shares_micro).toBe(144_665_001);
  });

  it('dates the price entered now, and leaves a missing price undated', async () => {
    await holdings.add(t.db, A.ctx(), newHolding());
    await holdings.add(t.db, A.ctx(), newHolding({ ticker: 'NEWB', priceCents: 0 }));

    expect((await find('CONY'))?.price_updated_on).toBe(TODAY);
    expect((await find('NEWB'))?.price_updated_on).toBeNull();
  });

  it('refuses a ticker that is in the household already, in any case', async () => {
    await holdings.add(t.db, A.ctx(), newHolding());

    await expect(
      holdings.add(t.db, A.ctx(), newHolding({ ticker: 'cony' })),
    ).rejects.toBeInstanceOf(Conflict);
    expect((await holdings.list(t.db, A.ctx())).filter((h) => h.ticker === 'CONY')).toHaveLength(1);
  });

  it('lets another household hold the same ticker', async () => {
    await holdings.add(t.db, A.ctx(), newHolding());

    await holdings.add(t.db, B.ctx(), newHolding());

    expect((await holdings.list(t.db, B.ctx())).map((h) => h.ticker)).toContain('CONY');
  });

  it.each([
    ['a ticker of 7 letters', { ticker: 'ABCDEFG' }],
    ['a ticker with a digit', { ticker: 'AB1' }],
    ['more than 6 decimals', { sharesMicro: 1.5 }],
    ['negative shares', { sharesMicro: -1 }],
    ['too many shares', { sharesMicro: 1_000_000_000_001 }],
    ['a price in fractions of a cent', { priceCents: 7.5 }],
    ['a negative price', { priceCents: -1 }],
    ['a price over $1,000,000', { priceCents: 100_000_001 }],
    ['an unknown way of paying', { payFrequency: 'hourly' as never }],
  ])('rejects %s', async (_name, over) => {
    await expect(holdings.add(t.db, A.ctx(), newHolding(over))).rejects.toBeInstanceOf(
      InvalidInput,
    );
  });

  it('Changing the shares leaves the price and its date alone', async () => {
    const id = A.holdingId;
    const before = await find(A.holdingTicker);

    await holdings.update(t.db, A.ctx(), id, { sharesMicro: 150_000_000 }, TODAY);

    expect(await find(A.holdingTicker)).toEqual({ ...before, shares_micro: 150_000_000 });
  });

  it('Changing the price dates it today, and leaves the shares alone', async () => {
    await holdings.update(t.db, A.ctx(), A.holdingId, { priceCents: 2_600 }, TODAY);

    expect(await find(A.holdingTicker)).toMatchObject({
      price_cents: 2_600,
      price_updated_on: TODAY,
      shares_micro: 144_665_000,
    });
  });

  it('changes both at once, and a price of zero is undated again', async () => {
    await holdings.update(t.db, A.ctx(), A.holdingId, { sharesMicro: 1, priceCents: 0 }, TODAY);

    expect(await find(A.holdingTicker)).toMatchObject({
      shares_micro: 1,
      price_cents: 0,
      price_updated_on: null,
    });
  });

  it.each([
    ['nothing to change', {}],
    ['negative shares', { sharesMicro: -1 }],
    ['a price over the limit', { priceCents: 100_000_001 }],
  ])('rejects an update with %s', async (_name, change) => {
    await expect(holdings.update(t.db, A.ctx(), A.holdingId, change, TODAY)).rejects.toBeInstanceOf(
      InvalidInput,
    );
  });

  it('does not find another household’s holding, or an unknown one', async () => {
    const attempts = [
      () => holdings.update(t.db, A.ctx(), B.holdingId, { priceCents: 1 }, TODAY),
      () =>
        holdings.update(
          t.db,
          A.ctx(),
          '99999999-9999-4999-8999-999999999999',
          { priceCents: 1 },
          TODAY,
        ),
      () => holdings.remove(t.db, A.ctx(), B.holdingId),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toBeInstanceOf(NotFound);
    expect(await holdings.list(t.db, B.ctx())).toHaveLength(1);
  });

  it('removes a holding, and keeps the trades made in it', async () => {
    await holdings.remove(t.db, A.ctx(), A.holdingId);

    expect(await holdings.list(t.db, A.ctx())).toEqual([]);
    const trades = await t.db
      .selectFrom('share_trades')
      .select('id')
      .where('household_id', '=', A.householdId)
      .execute();
    expect(trades).toHaveLength(1);
  });

  it('T21: a view-only member cannot change holdings', async () => {
    const view = A.ctx('view');

    await expect(holdings.add(t.db, view, newHolding())).rejects.toBeInstanceOf(Forbidden);
    await expect(
      holdings.update(t.db, view, A.holdingId, { priceCents: 1 }, TODAY),
    ).rejects.toBeInstanceOf(Forbidden);
    await expect(holdings.remove(t.db, view, A.holdingId)).rejects.toBeInstanceOf(Forbidden);
    expect((await holdings.list(t.db, view)).length).toBe(1);
  });
});
