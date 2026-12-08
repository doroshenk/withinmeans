import { createTestDb, type TestDb } from '@withinmeans/db/testing';
import { optionsIncomeByWeek } from '@withinmeans/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createContextFactory } from './context.js';
import { appRouter } from './router.js';
import {
  captureLogger,
  fakeIdentityProvider,
  fakeInviteDeps,
  fakeVerifier,
  testClock,
} from './testing.js';

const H1 = '11111111-1111-4111-8111-111111111111';
const H2 = '22222222-2222-4222-8222-222222222222';
const U_OWNER = '33333333-3333-4333-8333-333333333333';
const U_VIEW = '44444444-4444-4444-8444-444444444444';
const U_OTHER = '55555555-5555-4555-8555-555555555555';

let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  for (const table of [
    'option_trades',
    'share_trades',
    'holdings',
    'balance_snapshots',
    'accounts',
    'memberships',
    'users',
    'households',
  ] as const) {
    await t.db.deleteFrom(table).execute();
  }
  await t.db
    .insertInto('households')
    .values([
      { id: H1, name: 'One', mode: 'duo', timezone: 'America/New_York', first_month: '2026-11' },
      { id: H2, name: 'Two', mode: 'solo', timezone: 'America/New_York', first_month: '2026-11' },
    ])
    .execute();
  await t.db
    .insertInto('users')
    .values([
      { id: U_OWNER, email: 'owner@example.test', name: 'Olive', cognito_sub: 'sub-owner' },
      { id: U_VIEW, email: 'view@example.test', name: 'Vic', cognito_sub: 'sub-view' },
      { id: U_OTHER, email: 'other@example.test', name: 'Otto', cognito_sub: 'sub-other' },
    ])
    .execute();
  await t.db
    .insertInto('memberships')
    .values([
      { household_id: H1, user_id: U_OWNER, role: 'owner' },
      { household_id: H1, user_id: U_VIEW, role: 'view' },
      { household_id: H2, user_id: U_OTHER, role: 'owner' },
    ])
    .execute();
});

async function caller(sub: string) {
  const { logger } = captureLogger();
  const ctx = await createContextFactory({
    db: t.db,
    verifier: fakeVerifier,
    logger,
    identityProvider: fakeIdentityProvider(),
    clock: testClock,
    invites: fakeInviteDeps(),
  })(`Bearer good:${sub}`);
  return appRouter.createCaller(ctx);
}

const amd = {
  ticker: 'amd',
  kind: 'put' as const,
  strikeCents: 22_000,
  expiration: '2026-11-21',
  contracts: 1,
  openDate: '2026-11-10',
  premiumCents: 24_600,
};

describe('P3-02 options API', () => {
  it('starts empty, with today’s date', async () => {
    const owner = await caller('sub-owner');

    expect(await owner.optionTrades()).toEqual({ today: '2026-11-18', trades: [] });
  });

  it('T14: AMD put, premium $246 on Nov 10, bought back $96 on Nov 18 → week 2 +$246, week 3 −$96', async () => {
    const owner = await caller('sub-owner');
    const { id } = await owner.logOptionTrade(amd);

    await owner.closeOptionTrade({ id, date: '2026-11-18', costCents: 9_600 });

    const { trades } = await owner.optionTrades();
    expect(trades).toEqual([
      {
        ...amd,
        id,
        ticker: 'AMD',
        status: 'closed',
        closeDate: '2026-11-18',
        closeCostCents: 9_600,
        rolledFromId: null,
      },
    ]);
    expect(optionsIncomeByWeek(trades, '2026-11')).toEqual({
      1: 0,
      2: 24_600,
      3: -9_600,
      4: 0,
      5: 0,
    });
  });

  it('rolls a trade into a linked new one, then removing that undoes the roll', async () => {
    const owner = await caller('sub-owner');
    const { id } = await owner.logOptionTrade(amd);

    const next = await owner.rollOptionTrade({
      id,
      date: '2026-11-18',
      costCents: 9_600,
      strikeCents: 21_000,
      expiration: '2026-12-18',
      contracts: 1,
      premiumCents: 30_000,
    });

    const { trades } = await owner.optionTrades();
    expect(trades.find((trade) => trade.id === next.id)).toMatchObject({
      openDate: '2026-11-18',
      premiumCents: 30_000,
      rolledFromId: id,
      status: 'open',
    });
    expect(optionsIncomeByWeek(trades, '2026-11')).toEqual({
      1: 0,
      2: 24_600,
      3: 20_400,
      4: 0,
      5: 0,
    });

    await owner.removeOptionTrade({ id: next.id });
    expect((await owner.optionTrades()).trades).toMatchObject([{ id, status: 'open' }]);
  });

  it('expires a trade once its expiration day has come, by the household’s today', async () => {
    const owner = await caller('sub-owner');
    const later = await owner.logOptionTrade(amd);
    const due = await owner.logOptionTrade({ ...amd, expiration: '2026-11-18' });

    await expect(owner.expireOptionTrade({ id: later.id })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: 'This trade doesn’t expire until Nov 21.',
    });
    await owner.expireOptionTrade({ id: due.id });

    const { trades } = await owner.optionTrades();
    expect(trades.find((trade) => trade.id === due.id)).toMatchObject({
      status: 'expired',
      closeDate: '2026-11-18',
    });
  });

  it('T15: assigned leaves holdings unchanged and returns a “record the shares” prompt', async () => {
    const owner = await caller('sub-owner');
    await owner.addHolding({
      ticker: 'AMD',
      payFrequency: 'none',
      sharesMicro: 5_000_000,
      priceCents: 22_500,
    });
    const before = await owner.holdingsPage();
    const { id } = await owner.logOptionTrade(amd);

    const result = await owner.assignOptionTrade({ id, date: '2026-11-18' });

    expect(result.prompt).toEqual({
      ticker: 'AMD',
      side: 'buy',
      sharesMicro: 100_000_000,
      priceCents: 22_000,
      date: '2026-11-18',
      text: 'AMD put assigned Nov 18: record the buy of 100 shares at $220.00.',
    });
    expect(await owner.holdingsPage()).toEqual(before);
  });

  it('keeps one household’s trades from another', async () => {
    const owner = await caller('sub-owner');
    const other = await caller('sub-other');
    const { id } = await owner.logOptionTrade(amd);

    expect((await other.optionTrades()).trades).toEqual([]);
    await expect(other.assignOptionTrade({ id, date: '2026-11-18' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('a view-only member can look', async () => {
    const owner = await caller('sub-owner');
    await owner.logOptionTrade(amd);

    expect((await (await caller('sub-view')).optionTrades()).trades).toHaveLength(1);
  });
});
