import { openMonth } from '@withinmeans/db';
import { createTestDb, type TestDb } from '@withinmeans/db/testing';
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

const OWNER = { householdId: H1, userId: U_OWNER, role: 'owner' as const };
const NOW = new Date('2026-11-18T12:00:00Z');

let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  for (const table of [
    'money_moves',
    'paychecks',
    'bills',
    'months',
    'split_settings',
    'dividend_payments',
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

const everything = { savings: 0, checking: 0, reinvest_weekly: 100, reinvest_monthly: 0 };

/** The owner's November: open, all reinvested weekly, one weekly payer and $14.20 in week 3. */
async function november() {
  const owner = await caller('sub-owner');
  await openMonth(t.db, OWNER, '2026-11', NOW);
  await owner.saveSplits({
    applyFrom: 'this',
    splits: { options: everything, weekly: everything, monthly: everything },
  });
  await owner.addHolding({
    ticker: 'YMAX',
    payFrequency: 'weekly',
    sharesMicro: 10_000_000,
    priceCents: 1_385,
  });
  await owner.logDividend({ ticker: 'YMAX', date: '2026-11-17', amountCents: 1_420 });
  return owner;
}

const key = { ym: '2026-11', week: 3, bucket: 'reinvest_weekly' } as const;

const rows = async () =>
  (await t.db.selectFrom('money_moves').selectAll().execute()).map((m) => ({
    householdId: m.household_id,
    movedCents: Number(m.moved_cents),
    doneAt: m.done_at.toISOString(),
  }));

describe('P3-08 money moves API', () => {
  it('checks off everything available, at the time it is', async () => {
    const owner = await november();

    expect(await owner.checkOffMove(key)).toEqual({ movedCents: 1_420 });

    expect(await rows()).toEqual([
      { householdId: H1, movedCents: 1_420, doneAt: '2026-11-18T12:00:00.000Z' },
    ]);
  });

  it('“Moved a different amount” records less, and refuses more', async () => {
    const owner = await november();

    expect(await owner.checkOffMove({ ...key, movedCents: 1_000 })).toEqual({ movedCents: 1_000 });
    await expect(owner.checkOffMove({ ...key, movedCents: 1_421 })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: 'Only $14.20 is available to move.',
    });
  });

  it('T16: “Use” sets the move amount and leaves the holding’s shares unchanged', async () => {
    const owner = await november();

    expect(await owner.applyMoveSuggestion(key)).toEqual({ movedCents: 1_385 });

    const page = await owner.holdingsPage();
    expect(page.holdings.map((h) => h.sharesMicro)).toEqual([10_000_000]);
    // The money is now in the brokerage, waiting to buy.
    expect(page.cashCents).toBe(1_385);
  });

  it('unchecking deletes the move', async () => {
    const owner = await november();
    await owner.checkOffMove(key);

    await owner.uncheckMove(key);

    expect(await rows()).toEqual([]);
  });

  it('says to start a month that is not open', async () => {
    const owner = await november();

    await expect(owner.checkOffMove({ ...key, ym: '2026-12' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'Start that month first.',
    });
  });

  it('keeps each household to its own moves', async () => {
    const owner = await november();
    await owner.checkOffMove(key);
    const other = await caller('sub-other');

    await expect(other.uncheckMove(key)).rejects.toMatchObject({ code: 'NOT_FOUND' });

    expect(await rows()).toHaveLength(1);
  });
});

describe('F-04 the reinvest quarterly bucket through the API', () => {
  /** November with a quarterly payer that paid $50.00 in week 3, all of it to reinvest quarterly. */
  async function withQuarterly() {
    const owner = await november();
    await owner.addHolding({
      ticker: 'KO',
      payFrequency: 'quarterly',
      sharesMicro: 1_000_000,
      priceCents: 2_500,
    });
    await owner.logDividend({ ticker: 'KO', date: '2026-11-17', amountCents: 5_000 });
    return owner;
  }
  const quarterly = { ym: '2026-11', week: 3, bucket: 'reinvest_quarterly' } as const;

  it('checks off, and unchecks, a reinvest quarterly move', async () => {
    const owner = await withQuarterly();

    expect(await owner.checkOffMove({ ...quarterly, movedCents: 1_000 })).toEqual({
      movedCents: 1_000,
    });
    await owner.uncheckMove(quarterly);
    expect(await rows()).toEqual([]);
  });

  it('“Use” buys quarterly payers with what reinvest quarterly has', async () => {
    const owner = await withQuarterly();

    expect(await owner.applyMoveSuggestion(quarterly)).toEqual({ movedCents: 5_000 });
  });
});
