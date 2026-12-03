import { createTestDb, type TestDb } from '@withinmeans/db/testing';
import { SPLIT_PRESETS, splitsFor, type SplitSet } from '@withinmeans/domain';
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

const balanced = SPLIT_PRESETS[0]?.splits as SplitSet;
const saver = SPLIT_PRESETS[1]?.splits as SplitSet;

describe('P3-05 splits API', () => {
  it('starts with no splits, today’s month and no income', async () => {
    const owner = await caller('sub-owner');

    expect(await owner.allocationPage()).toEqual({
      currentYm: '2026-11',
      startYm: '2026-11',
      settings: [],
      income: { options: 0, weekly: 0, monthly: 0 },
    });
  });

  it('setup’s preset becomes the starting splits, once', async () => {
    const owner = await caller('sub-owner');

    await owner.saveStartingSplits({ preset: 'balanced' });

    const { settings } = await owner.allocationPage();
    expect(settings.map((s) => s.effectiveYm)).toEqual(['2026-11', '2026-11', '2026-11']);
    expect(splitsFor(settings, '2026-11', 'monthly')).toEqual(balanced.monthly);
    await expect(owner.saveStartingSplits({ preset: 'build_savings' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('Apply from next month leaves this month its splits; this month changes it too', async () => {
    const owner = await caller('sub-owner');
    await owner.saveStartingSplits({ preset: 'balanced' });

    await owner.saveSplits({ applyFrom: 'next', splits: saver });
    let { settings } = await owner.allocationPage();
    expect(splitsFor(settings, '2026-11', 'options')).toEqual(balanced.options);
    expect(splitsFor(settings, '2026-12', 'options')).toEqual(saver.options);

    await owner.saveSplits({ applyFrom: 'this', splits: saver });
    ({ settings } = await owner.allocationPage());
    expect(splitsFor(settings, '2026-11', 'options')).toEqual(saver.options);
  });

  it('the first splits apply from the first tracked month, whenever “apply from” says', async () => {
    const owner = await caller('sub-owner');

    await owner.saveSplits({ applyFrom: 'next', splits: saver });

    const { settings } = await owner.allocationPage();
    expect(splitsFor(settings, '2026-11', 'options')).toEqual(saver.options);
  });

  it('gives this month’s income by type, for the preview', async () => {
    const owner = await caller('sub-owner');
    await owner.addHolding({
      ticker: 'JEPQ',
      payFrequency: 'monthly',
      sharesMicro: 1_000_000,
      priceCents: 100,
    });
    await owner.logDividend({ ticker: 'JEPQ', date: '2026-11-17', amountCents: 5_000 });
    await owner.logOptionTrade({
      ticker: 'AMD',
      kind: 'put',
      strikeCents: 22_000,
      expiration: '2026-11-21',
      contracts: 1,
      openDate: '2026-11-10',
      premiumCents: 24_600,
    });

    expect((await owner.allocationPage()).income).toEqual({
      options: 24_600,
      weekly: 0,
      monthly: 5_000,
    });
  });

  it('keeps one household’s splits from another, and lets a view-only member look', async () => {
    const owner = await caller('sub-owner');
    await owner.saveStartingSplits({ preset: 'balanced' });

    expect((await (await caller('sub-other')).allocationPage()).settings).toEqual([]);
    expect((await (await caller('sub-view')).allocationPage()).settings).toHaveLength(3);
  });
});
