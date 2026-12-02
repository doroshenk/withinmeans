import { sql, type KyselyPlugin } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Forbidden, InvalidInput, NotFound } from '../context.js';
import { clearAll, seedHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { brokerage } from './brokerage.js';
import { holdings } from './holdings.js';
import { shareTrades, type NewShareTrade } from './shareTrades.js';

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

/** The seeded holding AAAA has 144.665 shares at $24.52. */
const trade = (over: Partial<NewShareTrade> = {}): NewShareTrade => ({
  ticker: 'AAAA',
  side: 'buy',
  date: TODAY,
  sharesMicro: 4_000_000,
  priceCents: 780,
  today: TODAY,
  ...over,
});

const mine = async () => (await holdings.list(t.db, A.ctx())).find((h) => h.ticker === 'AAAA');
const tradesOf = (ctx: ReturnType<Seeded['ctx']>) => shareTrades.list(t.db, ctx);

describe('P3-01 recording a buy or sell', () => {
  it('A buy changes shares and cash, and records what it cost', async () => {
    await brokerage.setCash(t.db, A.ctx(), 100_000, '2026-11-17');

    const recorded = await shareTrades.record(t.db, A.ctx(), trade());

    expect(recorded).toMatchObject({
      ticker: 'AAAA',
      side: 'buy',
      date: TODAY,
      shares_micro: 4_000_000,
      price_cents: 780,
      total_cents: 3_120,
    });
    expect((await mine())?.shares_micro).toBe(144_665_000 + 4_000_000);
    expect((await brokerage.get(t.db, A.ctx())).cashCents).toBe(100_000 - 3_120);
  });

  it('A sell takes shares out and brings cash in', async () => {
    await brokerage.setCash(t.db, A.ctx(), 100_000, '2026-11-17');

    await shareTrades.record(t.db, A.ctx(), trade({ side: 'sell', sharesMicro: 44_665_000 }));

    expect((await mine())?.shares_micro).toBe(100_000_000);
    // 44.665 shares at $7.80 is $348.387 → $348.39.
    expect((await brokerage.get(t.db, A.ctx())).cashCents).toBe(100_000 + 34_839);
  });

  it('rounds what a trade is worth to the cent, halves up', async () => {
    const recorded = await shareTrades.record(
      t.db,
      A.ctx(),
      trade({ sharesMicro: 500_000, priceCents: 1 }),
    );

    expect(recorded.total_cents).toBe(1);
  });

  it('A buy above the cash is allowed: the cash goes below zero', async () => {
    await brokerage.setCash(t.db, A.ctx(), 1_000, '2026-11-17');

    await shareTrades.record(t.db, A.ctx(), trade());

    expect((await brokerage.get(t.db, A.ctx())).cashCents).toBe(1_000 - 3_120);
  });

  it('Also use this as the ticker’s current price: sets it, dated today', async () => {
    await shareTrades.record(t.db, A.ctx(), trade({ updatePrice: true }));

    expect(await mine()).toMatchObject({ price_cents: 780, price_updated_on: TODAY });
  });

  it('otherwise leaves the price alone', async () => {
    await shareTrades.record(t.db, A.ctx(), trade());

    expect(await mine()).toMatchObject({ price_cents: 2_452, price_updated_on: '2026-11-15' });
  });

  it('cannot sell more than is owned, and then nothing changes', async () => {
    const before = await tradesOf(A.ctx());

    await expect(
      shareTrades.record(t.db, A.ctx(), trade({ side: 'sell', sharesMicro: 144_665_001 })),
    ).rejects.toBeInstanceOf(InvalidInput);

    expect((await mine())?.shares_micro).toBe(144_665_000);
    expect(await tradesOf(A.ctx())).toEqual(before);
  });

  it('can sell every share', async () => {
    await shareTrades.record(t.db, A.ctx(), trade({ side: 'sell', sharesMicro: 144_665_000 }));

    expect((await mine())?.shares_micro).toBe(0);
  });

  it('A buy changes shares and cash in one transaction: a failed record leaves both alone', async () => {
    const failing: KyselyPlugin = {
      transformQuery({ node }) {
        if (node.kind === 'InsertQueryNode' && JSON.stringify(node).includes('share_trades')) {
          throw new Error('disk on fire');
        }
        return node;
      },
      async transformResult({ result }) {
        return result;
      },
    };
    const before = await tradesOf(A.ctx());

    await expect(
      shareTrades.record(t.db.withPlugin(failing), A.ctx(), trade({ updatePrice: true })),
    ).rejects.toThrow('disk on fire');

    expect(await mine()).toMatchObject({ shares_micro: 144_665_000, price_cents: 2_452 });
    expect(await tradesOf(A.ctx())).toEqual(before);
  });

  it('two buys at once both count', async () => {
    await Promise.all([
      shareTrades.record(t.db, A.ctx(), trade({ sharesMicro: 1_000_000 })),
      shareTrades.record(t.db, A.ctx(), trade({ sharesMicro: 2_000_000 })),
    ]);

    expect((await mine())?.shares_micro).toBe(144_665_000 + 3_000_000);
    expect(await tradesOf(A.ctx())).toHaveLength(3);
  });

  it('a buy and a sell at once never sell shares that are not there', async () => {
    await shareTrades.record(t.db, A.ctx(), trade({ side: 'sell', sharesMicro: 144_000_000 }));

    const results = await Promise.allSettled([
      shareTrades.record(t.db, A.ctx(), trade({ side: 'sell', sharesMicro: 600_000 })),
      shareTrades.record(t.db, A.ctx(), trade({ side: 'sell', sharesMicro: 600_000 })),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await mine())?.shares_micro).toBe(65_000);
  });

  it('lists a household’s trades newest first, and no one else’s', async () => {
    await shareTrades.record(t.db, A.ctx(), trade({ date: '2026-11-20' }));
    await shareTrades.record(t.db, A.ctx(), trade({ date: '2026-11-17' }));

    const dates = (await tradesOf(A.ctx())).map((x) => x.date);

    expect(dates).toEqual(['2026-11-20', '2026-11-17', '2026-11-16']);
    expect((await tradesOf(B.ctx())).map((x) => x.ticker)).toEqual(['BBBB']);
  });

  it.each([
    ['an unknown ticker', { ticker: 'NOPE' }, NotFound],
    ['another household’s ticker', { ticker: 'BBBB' }, NotFound],
    ['no shares', { sharesMicro: 0 }, InvalidInput],
    ['a fraction of a millionth', { sharesMicro: 1.5 }, InvalidInput],
    ['no price', { priceCents: 0 }, InvalidInput],
    ['a price over $1,000,000', { priceCents: 100_000_001 }, InvalidInput],
    ['a bad date', { date: '2026-02-30' }, InvalidInput],
    ['a date in words', { date: 'today' }, InvalidInput],
  ])('rejects %s', async (_name, over, error) => {
    await expect(shareTrades.record(t.db, A.ctx(), trade(over))).rejects.toBeInstanceOf(error);
    expect((await tradesOf(A.ctx())).length).toBe(1);
  });

  it('T21: a view-only member cannot record a trade', async () => {
    await expect(shareTrades.record(t.db, A.ctx('view'), trade())).rejects.toBeInstanceOf(
      Forbidden,
    );
    expect((await tradesOf(A.ctx('view'))).length).toBe(1);
  });
});

describe('P3-01 trades are kept as they were', () => {
  it('a later price change does not change an earlier trade', async () => {
    await shareTrades.record(t.db, A.ctx(), trade());
    await holdings.update(t.db, A.ctx(), A.holdingId, { priceCents: 9_999 }, TODAY);

    const recorded = (await tradesOf(A.ctx())).find((x) => x.date === TODAY);

    expect(recorded).toMatchObject({ price_cents: 780, total_cents: 3_120 });
  });

  it('keeps the share count a trade left in the database as plain integers', async () => {
    await shareTrades.record(t.db, A.ctx(), trade({ sharesMicro: 1 }));

    const { rows } = await sql<{ shares_micro: string }>`
      SELECT shares_micro::text FROM holdings WHERE ticker = 'AAAA' AND household_id = ${A.householdId}`.execute(
      t.db,
    );
    expect(rows[0]?.shares_micro).toBe('144665001');
  });
});
