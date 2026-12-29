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
    'carry_ins',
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
  await owner.logOptionTrade({
    ticker: 'AMD',
    kind: 'put',
    strikeCents: 22_000,
    expiration: '2026-11-28',
    contracts: 1,
    openDate: '2026-11-10',
    premiumCents: 24_600,
  });
  await owner.checkOffMove({
    ym: '2026-11',
    week: 3,
    bucket: 'reinvest_weekly',
    movedCents: 1_000,
  });
  await t.db
    .insertInto('carry_ins')
    .values({ household_id: H1, ym: '2026-11', bucket: 'checking', amount_cents: 1_240 })
    .execute();
  return owner;
}

describe('P3-09 income page API', () => {
  it('gives this month: income, holdings, splits, carry-in and checked-off moves', async () => {
    const owner = await november();

    const page = await owner.incomePage({});

    expect(page).toMatchObject({
      today: '2026-11-18',
      ym: '2026-11',
      status: 'open',
      trades: [{ ticker: 'AMD', premiumCents: 24_600 }],
      payments: [{ ticker: 'YMAX', amountCents: 1_420, incomeType: 'weekly' }],
      holdings: [{ ticker: 'YMAX', priceCents: 1_385, priceUpdatedOn: '2026-11-18' }],
      carryIn: { savings: 0, checking: 1_240, reinvest_weekly: 0, reinvest_monthly: 0 },
      moves: [{ week: 3, bucket: 'reinvest_weekly', movedCents: 1_000 }],
    });
    expect(page.settings).toHaveLength(4); // F-04: four income types
  });

  it('gives another month, not started, with none of this month’s moves', async () => {
    const owner = await november();

    expect(await owner.incomePage({ ym: '2026-12' })).toMatchObject({
      ym: '2026-12',
      status: 'not-started',
      carryIn: { savings: 0, checking: 0, reinvest_weekly: 0, reinvest_monthly: 0 },
      moves: [],
    });
  });

  it('can be read by a view-only member', async () => {
    await november();

    const viewer = await caller('sub-view');

    expect((await viewer.incomePage({})).moves).toHaveLength(1);
  });

  it('shows each household only its own', async () => {
    await november();

    const other = await caller('sub-other');

    expect(await other.incomePage({})).toMatchObject({
      status: 'not-started',
      trades: [],
      payments: [],
      holdings: [],
      settings: [],
      carryIn: { checking: 0 },
      moves: [],
    });
  });

  it('refuses a month that is not one', async () => {
    const owner = await caller('sub-owner');

    await expect(owner.incomePage({ ym: '2026-13' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });
});
