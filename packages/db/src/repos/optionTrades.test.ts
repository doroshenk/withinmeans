import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Conflict, Forbidden, InvalidInput, NotFound } from '../context.js';
import { clearAll, seedHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { brokerage } from './brokerage.js';
import { holdings } from './holdings.js';
import { optionTrades, type NewOptionTrade, type OptionRoll } from './optionTrades.js';
import { shareTrades } from './shareTrades.js';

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
  await t.db.deleteFrom('option_trades').execute();
});

const TODAY = '2026-11-18';

const amd = (over: Partial<NewOptionTrade> = {}): NewOptionTrade => ({
  ticker: 'amd',
  kind: 'put',
  strikeCents: 22_000,
  expiration: '2026-11-21',
  contracts: 1,
  openDate: '2026-11-10',
  premiumCents: 24_600,
  ...over,
});

const roll = (over: Partial<OptionRoll> = {}): OptionRoll => ({
  date: TODAY,
  costCents: 9_600,
  strikeCents: 21_000,
  expiration: '2026-12-18',
  contracts: 2,
  premiumCents: 30_000,
  ...over,
});

const log = (over: Partial<NewOptionTrade> = {}) => optionTrades.create(t.db, A.ctx(), amd(over));
const all = () => optionTrades.list(t.db, A.ctx());
const one = async (id: string) => (await all()).find((row) => row.id === id);

const closeMonth = (ym: string) =>
  t.db
    .updateTable('months')
    .set({ status: 'closed', closed_at: new Date() })
    .where('household_id', '=', A.householdId)
    .where('ym', '=', ym)
    .execute();

describe('P3-02 logging an options trade', () => {
  it('keeps an open trade with its premium, ticker upper case', async () => {
    const row = await log();

    expect(await all()).toEqual([row]);
    expect(row).toMatchObject({
      ticker: 'AMD',
      kind: 'put',
      strike_cents: 22_000,
      expiration: '2026-11-21',
      contracts: 1,
      open_date: '2026-11-10',
      premium_cents: 24_600,
      status: 'open',
      close_date: null,
      close_cost_cents: null,
      rolled_from_id: null,
    });
  });

  it('lists the newest open date first', async () => {
    await log({ openDate: '2026-11-03' });
    await log({ openDate: '2026-11-14' });

    expect((await all()).map((row) => row.open_date)).toEqual(['2026-11-14', '2026-11-03']);
  });

  it.each([
    { ticker: 'A1' },
    { kind: 'straddle' as 'put' },
    { strikeCents: 0 },
    { contracts: 0 },
    { contracts: 1.5 },
    { premiumCents: 0 },
    { premiumCents: 1_000_000_001 },
    { openDate: '2026-02-30' },
    { expiration: '2026-11-09' },
  ])('refuses %o', async (over) => {
    await expect(log(over)).rejects.toThrow(InvalidInput);
    expect(await all()).toEqual([]);
  });

  it('refuses a trade opened in a closed month', async () => {
    await closeMonth('2026-11');

    await expect(log()).rejects.toThrow(Conflict);
  });
});

describe('P3-02 lifecycle', () => {
  it('Expired: dated the expiration day, with no cost', async () => {
    const { id } = await log();

    await optionTrades.expire(t.db, A.ctx(), id, '2026-11-23');

    expect(await one(id)).toMatchObject({
      status: 'expired',
      close_date: '2026-11-21',
      close_cost_cents: null,
    });
  });

  it('cannot expire before the expiration day', async () => {
    const { id } = await log();

    await expect(optionTrades.expire(t.db, A.ctx(), id, TODAY)).rejects.toThrow(InvalidInput);
    expect((await one(id))?.status).toBe('open');
  });

  it('T14: closed with the buy-back cost and date', async () => {
    const { id } = await log();

    await optionTrades.close(t.db, A.ctx(), id, { date: TODAY, costCents: 9_600 });

    expect(await one(id)).toMatchObject({
      status: 'closed',
      close_date: TODAY,
      close_cost_cents: 9_600,
      premium_cents: 24_600,
    });
  });

  it('Rolling closes the old trade at a cost and opens a linked new one that day', async () => {
    const { id } = await log();

    const next = await optionTrades.roll(t.db, A.ctx(), id, roll());

    expect(await one(id)).toMatchObject({
      status: 'rolled',
      close_date: TODAY,
      close_cost_cents: 9_600,
    });
    expect(await one(next.id)).toMatchObject({
      ticker: 'AMD',
      kind: 'put',
      strike_cents: 21_000,
      expiration: '2026-12-18',
      contracts: 2,
      open_date: TODAY,
      premium_cents: 30_000,
      status: 'open',
      rolled_from_id: id,
    });
  });

  it('a roll that cannot open its new trade leaves the old one open', async () => {
    const { id } = await log();

    await expect(
      optionTrades.roll(t.db, A.ctx(), id, roll({ expiration: '2026-11-17' })),
    ).rejects.toThrow(InvalidInput);

    expect(await all()).toHaveLength(1);
    expect((await one(id))?.status).toBe('open');
  });

  it('T15: assigned records the date and leaves holdings, share trades and cash unchanged', async () => {
    const { id } = await log({ ticker: A.holdingTicker });
    const before = [
      await holdings.list(t.db, A.ctx()),
      await shareTrades.list(t.db, A.ctx()),
      await brokerage.get(t.db, A.ctx()),
    ];

    const row = await optionTrades.assign(t.db, A.ctx(), id, { date: TODAY });

    expect(row).toMatchObject({ status: 'assigned', close_date: TODAY, close_cost_cents: null });
    expect([
      await holdings.list(t.db, A.ctx()),
      await shareTrades.list(t.db, A.ctx()),
      await brokerage.get(t.db, A.ctx()),
    ]).toEqual(before);
  });

  it('a trade that is closed out takes no further action', async () => {
    const { id } = await log();
    await optionTrades.close(t.db, A.ctx(), id, { date: TODAY, costCents: 9_600 });

    for (const again of [
      () => optionTrades.expire(t.db, A.ctx(), id, '2026-12-01'),
      () => optionTrades.close(t.db, A.ctx(), id, { date: TODAY, costCents: 1 }),
      () => optionTrades.roll(t.db, A.ctx(), id, roll()),
      () => optionTrades.assign(t.db, A.ctx(), id, { date: TODAY }),
    ]) {
      await expect(again()).rejects.toThrow('This trade is already closed out.');
    }
    expect((await one(id))?.close_cost_cents).toBe(9_600);
  });

  it('refuses a date before the trade opened, a day that does not exist or a bad cost', async () => {
    const { id } = await log();

    await expect(
      optionTrades.close(t.db, A.ctx(), id, { date: '2026-11-09', costCents: 1 }),
    ).rejects.toThrow(InvalidInput);
    await expect(optionTrades.assign(t.db, A.ctx(), id, { date: '2026-11-31' })).rejects.toThrow(
      InvalidInput,
    );
    await expect(
      optionTrades.close(t.db, A.ctx(), id, { date: TODAY, costCents: -1 }),
    ).rejects.toThrow(InvalidInput);
    await expect(optionTrades.expire(t.db, A.ctx(), id, 'today')).rejects.toThrow(InvalidInput);
    expect((await one(id))?.status).toBe('open');
  });

  it('refuses every action dated in a closed month', async () => {
    const { id } = await log();
    await closeMonth('2026-11');

    for (const action of [
      () => optionTrades.expire(t.db, A.ctx(), id, '2026-12-01'),
      () => optionTrades.close(t.db, A.ctx(), id, { date: TODAY, costCents: 1 }),
      () => optionTrades.roll(t.db, A.ctx(), id, roll()),
      () => optionTrades.assign(t.db, A.ctx(), id, { date: TODAY }),
      () => optionTrades.remove(t.db, A.ctx(), id),
    ]) {
      await expect(action()).rejects.toThrow(Conflict);
    }
    expect((await one(id))?.status).toBe('open');
  });

  it('a trade from a closed month can still be bought back in a later one', async () => {
    const { id } = await log({ openDate: '2026-10-30' });
    await t.db
      .insertInto('months')
      .values({
        household_id: A.householdId,
        ym: '2026-10',
        status: 'closed',
        started_at: new Date('2026-10-01T12:00:00Z'),
        closed_at: new Date('2026-11-01T12:00:00Z'),
      })
      .execute();

    await optionTrades.close(t.db, A.ctx(), id, { date: '2026-11-02', costCents: 1 });

    expect((await one(id))?.status).toBe('closed');
    // Removing it would change October.
    await expect(optionTrades.remove(t.db, A.ctx(), id)).rejects.toThrow(Conflict);
  });
});

describe('P3-02 removing a trade', () => {
  it('refuses to remove a trade bought back in a month that has since closed', async () => {
    const { id } = await log({ openDate: '2026-10-30' });
    await optionTrades.close(t.db, A.ctx(), id, { date: '2026-11-02', costCents: 1 });
    await closeMonth('2026-11');

    await expect(optionTrades.remove(t.db, A.ctx(), id)).rejects.toThrow(Conflict);
    expect(await all()).toHaveLength(1);
  });

  it('removes it', async () => {
    const { id } = await log();

    await optionTrades.remove(t.db, A.ctx(), id);

    expect(await all()).toEqual([]);
  });

  it('removing the new trade of a roll undoes the roll', async () => {
    const { id } = await log();
    const next = await optionTrades.roll(t.db, A.ctx(), id, roll());

    await optionTrades.remove(t.db, A.ctx(), next.id);

    expect(await all()).toHaveLength(1);
    expect(await one(id)).toMatchObject({
      status: 'open',
      close_date: null,
      close_cost_cents: null,
    });
  });

  it('a rolled trade cannot be removed while its new trade is there', async () => {
    const { id } = await log();
    await optionTrades.roll(t.db, A.ctx(), id, roll());

    await expect(optionTrades.remove(t.db, A.ctx(), id)).rejects.toThrow(Conflict);
    expect(await all()).toHaveLength(2);
  });

  it('refuses an unknown id and view-only members', async () => {
    const { id } = await log();

    await expect(optionTrades.remove(t.db, A.ctx(), A.holdingId)).rejects.toThrow(NotFound);
    await expect(optionTrades.remove(t.db, A.ctx('view'), id)).rejects.toThrow(Forbidden);
  });
});
