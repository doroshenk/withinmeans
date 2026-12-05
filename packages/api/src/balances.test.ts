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

const refused = (code: string) => expect.objectContaining({ code });

describe('P3-11 Update balance (spec §5.8)', () => {
  it('lists the bank accounts with their latest balance, and not the brokerage', async () => {
    const owner = await caller('sub-owner');
    const { id } = await owner.addAccount({
      name: 'Everyday checking',
      type: 'checking',
      balanceCents: 124_692,
    });
    await owner.saveBrokerageCash({ cashCents: 15_445 });

    expect(await owner.balancesPage()).toEqual({
      today: '2026-11-18',
      accounts: [
        {
          id,
          name: 'Everyday checking',
          type: 'checking',
          balanceCents: 124_692,
          balanceDate: '2026-11-18',
        },
      ],
    });
  });

  it('saves a new balance, which view-only members then see', async () => {
    const owner = await caller('sub-owner');
    const { id } = await owner.addAccount({ name: 'Savings', type: 'savings', balanceCents: 100 });

    await owner.updateBalance({ accountId: id, date: '2026-11-18', balanceCents: 1_842_055 });

    const view = await caller('sub-view');
    const saved = (await view.balancesPage()).accounts.find((a) => a.id === id);
    expect(saved).toMatchObject({ balanceCents: 1_842_055, balanceDate: '2026-11-18' });
  });

  it('refuses a day that hasn’t come, or one before the latest balance', async () => {
    const owner = await caller('sub-owner');
    const { id } = await owner.addAccount({ name: 'Cash', type: 'cash', balanceCents: 5_000 });

    for (const date of ['2026-11-19', '2026-11-17']) {
      await expect(owner.updateBalance({ accountId: id, date, balanceCents: 1 })).rejects.toEqual(
        refused('BAD_REQUEST'),
      );
    }
    const kept = (await owner.balancesPage()).accounts.find((a) => a.id === id);
    expect(kept?.balanceCents).toBe(5_000);
  });

  it('refuses another household’s account, the brokerage and a removed account', async () => {
    const owner = await caller('sub-owner');
    const other = await caller('sub-other');
    const theirs = await other.addAccount({ name: 'Theirs', type: 'checking', balanceCents: 1 });
    const gone = await owner.addAccount({ name: 'Gone', type: 'cash', balanceCents: 1 });
    await owner.removeAccount({ id: gone.id });
    await owner.saveBrokerageCash({ cashCents: 100 });
    const brokerageRow = await t.db
      .selectFrom('accounts')
      .select('id')
      .where('household_id', '=', H1)
      .where('type', '=', 'brokerage')
      .executeTakeFirstOrThrow();

    for (const accountId of [theirs.id, gone.id, brokerageRow.id]) {
      await expect(
        owner.updateBalance({ accountId, date: '2026-11-18', balanceCents: 9 }),
      ).rejects.toEqual(refused('NOT_FOUND'));
    }
  });
});
