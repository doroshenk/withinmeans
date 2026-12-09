import { createTestDb, type TestDb } from '@withinmeans/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
afterAll(async () => {
  await t.destroy();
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

describe('P1-10 setup accounts API', () => {
  it('starts empty, with a $0 cushion', async () => {
    const owner = await caller('sub-owner');
    expect(await owner.setupAccounts()).toEqual({ accounts: [], cushionCents: 0 });
  });

  it('saving step 2 as done with no accounts is a CONFLICT; with one it works', async () => {
    const owner = await caller('sub-owner');
    await expect(owner.saveSetupStep({ step: 2, status: 'done' })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'Add at least one account.',
    });

    await owner.addAccount({ name: 'Joint', type: 'checking', balanceCents: 123_456 });
    expect(await owner.saveSetupStep({ step: 2, status: 'done' })).toEqual({
      step: 2,
      status: 'done',
    });
  });

  it('adds accounts: the balance is the first snapshot, dated today in the household zone', async () => {
    const owner = await caller('sub-owner');
    const { id } = await owner.addAccount({
      name: 'Rainy day',
      type: 'savings',
      balanceCents: 500,
    });

    const view = await owner.setupAccounts();
    expect(view.accounts.map((a) => [a.name, a.type, a.balanceCents, a.isPrimaryChecking])).toEqual(
      [
        ['Joint', 'checking', 123_456, true],
        ['Rainy day', 'savings', 500, false],
      ],
    );
    const snap = await t.db
      .selectFrom('balance_snapshots')
      .select('date')
      .where('account_id', '=', id)
      .executeTakeFirstOrThrow();
    expect(String(snap.date)).toContain('2026-11-18');
  });

  it('the cushion is saved and read back; negative is BAD_REQUEST', async () => {
    const owner = await caller('sub-owner');
    await owner.setCushion({ cushionCents: 100_000 });
    expect((await owner.setupAccounts()).cushionCents).toBe(100_000);
    await expect(owner.setCushion({ cushionCents: -5 })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('removing the primary checking account promotes the next one', async () => {
    const owner = await caller('sub-owner');
    await owner.addAccount({ name: 'Spending', type: 'checking', balanceCents: 1_000 });
    const before = (await owner.setupAccounts()).accounts;
    const joint = before.find((a) => a.name === 'Joint');

    await owner.removeAccount({ id: joint?.id ?? '' });

    const after = (await owner.setupAccounts()).accounts;
    expect(after.map((a) => [a.name, a.isPrimaryChecking])).toEqual([
      ['Rainy day', false],
      ['Spending', true],
    ]);
  });

  it('another household sees none of it, and cannot remove it', async () => {
    const other = await caller('sub-other');
    expect(await other.setupAccounts()).toEqual({ accounts: [], cushionCents: 0 });
    const theirs = (await (await caller('sub-owner')).setupAccounts()).accounts[0];
    await expect(other.removeAccount({ id: theirs?.id ?? '' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('a view-only member can read, not change', async () => {
    const view = await caller('sub-view');
    expect((await view.setupAccounts()).accounts.length).toBeGreaterThan(0);
    await expect(
      view.addAccount({ name: 'X', type: 'cash', balanceCents: 0 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('F-01 a setup balance "as of" a past day', () => {
  it('says what days a balance may be dated: the first month’s first day through today', async () => {
    const owner = await caller('sub-owner');

    expect(await owner.setupBalanceDates()).toEqual({
      today: '2026-11-18',
      earliest: '2026-11-01',
    });
  });

  it('stores the balance as of the day picked', async () => {
    const owner = await caller('sub-owner');
    const { id } = await owner.addAccount({
      name: 'As of the 1st',
      type: 'checking',
      balanceCents: 200_000,
      asOf: '2026-11-01',
    });

    const snap = await t.db
      .selectFrom('balance_snapshots')
      .select('date')
      .where('account_id', '=', id)
      .executeTakeFirstOrThrow();
    expect(String(snap.date)).toContain('2026-11-01');
  });

  it.each([
    ['2026-10-31', 'Pick Sun, Nov 1 or later: your first month starts then.'],
    ['2026-11-19', 'That day hasn’t come yet.'],
  ])('refuses %s, and creates no account', async (asOf, message) => {
    const owner = await caller('sub-owner');
    const before = (await owner.setupAccounts()).accounts.length;

    await expect(
      owner.addAccount({ name: 'Too early or late', type: 'cash', balanceCents: 0, asOf }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST', message });
    expect((await owner.setupAccounts()).accounts).toHaveLength(before);
  });

  it('money recorded after that day counts towards the expected balance (spec §5.8)', async () => {
    const owner = await caller('sub-owner');
    const { id } = await owner.addAccount({
      name: 'Since the 1st',
      type: 'savings',
      balanceCents: 50_000,
      asOf: '2026-11-01',
    });
    await owner.addOtherIncome({
      date: '2026-11-05',
      source: 'Gift',
      type: 'gift',
      amountCents: 25_000,
      accountId: id,
    });

    const account = (await owner.balancesPage()).accounts.find((a) => a.id === id);
    expect(account).toMatchObject({
      balanceCents: 50_000,
      balanceDate: '2026-11-01',
      sinceCents: 25_000,
    });
  });

  it('a view-only member can read the dates, not add', async () => {
    const view = await caller('sub-view');

    expect((await view.setupBalanceDates()).earliest).toBe('2026-11-01');
    await expect(
      view.addAccount({ name: 'X', type: 'cash', balanceCents: 0, asOf: '2026-11-02' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('F-01 review: a household that starts next month', () => {
  const H3 = '66666666-6666-4666-8666-666666666666';
  const U_FRESH = '77777777-7777-4777-8777-777777777777';

  beforeAll(async () => {
    await t.db
      .insertInto('households')
      .values({
        id: H3,
        name: 'Fresh',
        mode: 'solo',
        timezone: 'America/New_York',
        first_month: '2026-12',
      })
      .execute();
    await t.db
      .insertInto('users')
      .values({ id: U_FRESH, email: 'fresh@example.test', name: 'Fay', cognito_sub: 'sub-fresh' })
      .execute();
    await t.db
      .insertInto('memberships')
      .values({ household_id: H3, user_id: U_FRESH, role: 'owner' })
      .execute();
  });

  it('can only date a balance today, and adding one with no date works', async () => {
    const fresh = await caller('sub-fresh');

    expect(await fresh.setupBalanceDates()).toEqual({
      today: '2026-11-18',
      earliest: '2026-11-18',
    });
    await fresh.addAccount({ name: 'Checking', type: 'checking', balanceCents: 1_000 });
    expect((await fresh.setupAccounts()).accounts).toHaveLength(1);
  });
});

describe('F-01: "Update balance" after a balance dated earlier (spec §5.8)', () => {
  it('compares today’s balance with the earlier balance plus what came in since', async () => {
    const owner = await caller('sub-owner');
    const { id } = await owner.addAccount({
      name: 'Back-dated',
      type: 'savings',
      balanceCents: 50_000,
      asOf: '2026-11-01',
    });
    await owner.addOtherIncome({
      date: '2026-11-05',
      source: 'Gift',
      type: 'gift',
      amountCents: 25_000,
      accountId: id,
    });

    // Expected today: $500 + $250 = $750. $760 is $10 more, logged as one-time income.
    await expect(
      owner.updateBalance({
        accountId: id,
        date: '2026-11-18',
        balanceCents: 76_000,
        log: { gapCents: 500 },
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await owner.updateBalance({
      accountId: id,
      date: '2026-11-18',
      balanceCents: 76_000,
      log: { gapCents: 1_000 },
    });

    const account = (await owner.balancesPage()).accounts.find((a) => a.id === id);
    expect(account).toMatchObject({ balanceCents: 76_000, balanceDate: '2026-11-18' });
  });
});
