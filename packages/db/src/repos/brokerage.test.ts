import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Forbidden, InvalidInput } from '../context.js';
import { clearAll, seedHousehold, type Seeded } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { accounts } from './accounts.js';
import { balanceSnapshots } from './balanceSnapshots.js';
import { brokerage } from './brokerage.js';
import { shareTrades } from './shareTrades.js';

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

const brokerageAccounts = async (ctx = A.ctx()) =>
  (await accounts.list(t.db, ctx)).filter((a) => a.type === 'brokerage');

describe('P3-01 brokerage cash (spec §5.8)', () => {
  it('with no cash entered, is what the trades alone made of it', async () => {
    // The seeded buy cost $312.00 and there is no cash snapshot to start from.
    expect(await brokerage.get(t.db, A.ctx())).toEqual({
      accountId: null,
      cashCents: -A.tradeTotalCents,
      snapshotDate: null,
    });
  });

  it('entering the cash makes the one brokerage account, with a snapshot', async () => {
    const { accountId } = await brokerage.setCash(t.db, A.ctx(), 15_445, '2026-11-18');

    const accountsNow = await brokerageAccounts();
    expect(accountsNow.map((a) => [a.id, a.name, a.is_primary_checking])).toEqual([
      [accountId, 'Brokerage', false],
    ]);
    expect(await brokerage.get(t.db, A.ctx())).toEqual({
      accountId,
      cashCents: 15_445,
      snapshotDate: '2026-11-18',
    });
    expect((await balanceSnapshots.latest(t.db, A.ctx(), accountId))?.balance_cents).toBe(15_445);
  });

  it('entering it again adds a snapshot to the same account', async () => {
    const first = await brokerage.setCash(t.db, A.ctx(), 15_445, '2026-11-18');

    const second = await brokerage.setCash(t.db, A.ctx(), 20_000, '2026-11-19');

    expect(second.accountId).toBe(first.accountId);
    expect(await brokerageAccounts()).toHaveLength(1);
    expect((await brokerage.get(t.db, A.ctx())).cashCents).toBe(20_000);
  });

  it('two entries at once still make one account', async () => {
    await Promise.all([
      brokerage.setCash(t.db, A.ctx(), 1_000, '2026-11-18'),
      brokerage.setCash(t.db, A.ctx(), 2_000, '2026-11-18'),
    ]);

    expect(await brokerageAccounts()).toHaveLength(1);
  });

  it('counts only trades dated after the snapshot', async () => {
    await brokerage.setCash(t.db, A.ctx(), 100_000, '2026-11-16');

    // The seeded buy is dated Nov 16, so the snapshot already counts it.
    expect((await brokerage.get(t.db, A.ctx())).cashCents).toBe(100_000);

    await shareTrades.record(t.db, A.ctx(), {
      ticker: 'AAAA',
      side: 'sell',
      date: '2026-11-17',
      sharesMicro: 1_000_000,
      priceCents: 2_500,
      today: '2026-11-18',
    });
    expect((await brokerage.get(t.db, A.ctx())).cashCents).toBe(102_500);
  });

  it('a trade of the snapshot’s own day counts if it was recorded after the cash was entered', async () => {
    await brokerage.setCash(t.db, A.ctx(), 100_000, '2026-11-17');

    await shareTrades.record(t.db, A.ctx(), {
      ticker: 'AAAA',
      side: 'buy',
      date: '2026-11-17',
      sharesMicro: 1_000_000,
      priceCents: 2_500,
      today: '2026-11-17',
    });

    expect((await brokerage.get(t.db, A.ctx())).cashCents).toBe(100_000 - 2_500);
  });

  it('a trade of the snapshot’s own day recorded before the cash was entered is already in it', async () => {
    await shareTrades.record(t.db, A.ctx(), {
      ticker: 'AAAA',
      side: 'buy',
      date: '2026-11-17',
      sharesMicro: 1_000_000,
      priceCents: 2_500,
      today: '2026-11-17',
    });

    await brokerage.setCash(t.db, A.ctx(), 100_000, '2026-11-17');

    expect((await brokerage.get(t.db, A.ctx())).cashCents).toBe(100_000);
  });

  it('uses the newest snapshot', async () => {
    await brokerage.setCash(t.db, A.ctx(), 100_000, '2026-11-10');
    await brokerage.setCash(t.db, A.ctx(), 5_000, '2026-11-20');

    expect(await brokerage.get(t.db, A.ctx())).toMatchObject({
      cashCents: 5_000,
      snapshotDate: '2026-11-20',
    });
  });

  it('keeps one household’s cash out of the other’s', async () => {
    await brokerage.setCash(t.db, A.ctx(), 100_000, '2026-11-18');

    expect(await brokerage.get(t.db, B.ctx())).toMatchObject({
      accountId: null,
      cashCents: -B.tradeTotalCents,
    });
    expect(await brokerageAccounts(B.ctx())).toEqual([]);
  });

  it.each([
    ['cash below zero', -1, '2026-11-18'],
    ['part of a cent', 1.5, '2026-11-18'],
    ['a bad date', 100, '2026-02-30'],
  ])('rejects %s', async (_name, cents, date) => {
    await expect(brokerage.setCash(t.db, A.ctx(), cents, date)).rejects.toBeInstanceOf(
      InvalidInput,
    );
    expect(await brokerageAccounts()).toEqual([]);
  });

  it('T21: a view-only member cannot enter cash', async () => {
    await expect(brokerage.setCash(t.db, A.ctx('view'), 100, '2026-11-18')).rejects.toBeInstanceOf(
      Forbidden,
    );
    expect(await brokerageAccounts()).toEqual([]);
  });
});

describe('P3-01 the brokerage account cannot be archived like a bank account', () => {
  it('refuses, so the cash and its snapshots stay in one account', async () => {
    const { accountId } = await brokerage.setCash(t.db, A.ctx(), 15_445, '2026-11-18');

    await expect(accounts.archive(t.db, A.ctx(), accountId)).rejects.toBeInstanceOf(InvalidInput);

    expect(await brokerageAccounts()).toHaveLength(1);
    expect((await brokerage.get(t.db, A.ctx())).cashCents).toBe(15_445);
  });

  it('still archives a bank account', async () => {
    await accounts.archive(t.db, A.ctx(), A.accountId);

    expect((await accounts.list(t.db, A.ctx())).map((a) => a.id)).not.toContain(A.accountId);
  });
});
