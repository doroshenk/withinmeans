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
const U_OWNER = '33333333-3333-4333-8333-333333333333';

let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
  await t.db
    .insertInto('households')
    .values({
      id: H1,
      name: 'One',
      mode: 'solo',
      timezone: 'America/New_York',
      first_month: '2026-11',
    })
    .execute();
  await t.db
    .insertInto('users')
    .values({ id: U_OWNER, email: 'owner@example.test', name: 'Olive', cognito_sub: 'sub-owner' })
    .execute();
  await t.db
    .insertInto('memberships')
    .values({ household_id: H1, user_id: U_OWNER, role: 'owner' })
    .execute();
});
afterAll(async () => {
  await t.destroy();
});

async function caller() {
  const { logger } = captureLogger();
  const ctx = await createContextFactory({
    db: t.db,
    verifier: fakeVerifier,
    logger,
    identityProvider: fakeIdentityProvider(),
    clock: testClock,
    invites: fakeInviteDeps(),
  })('Bearer good:sub-owner');
  return appRouter.createCaller(ctx);
}

describe('P6-02 what the "It landed" sheet needs (spec §6.15)', () => {
  it('gives the last received amount and what was moved to checking; Undo restores the expected paycheck exactly', async () => {
    const owner = await caller();
    await owner.addPaySchedule({
      name: 'Main job',
      frequency: 'biweekly',
      anchorDate: '2026-11-06',
      usualCents: 322_500,
    });
    await owner.startFirstMonth({ choice: 'this' });
    await t.db
      .insertInto('money_moves')
      .values({
        household_id: H1,
        ym: '2026-11',
        week: 1,
        bucket: 'checking',
        moved_cents: 35_805,
        done_at: new Date('2026-11-06T12:00:00Z'),
      })
      .execute();
    const [nov6, nov20] = (await owner.paychecksPage({})).paychecks;
    await owner.markPaycheckReceived({
      id: nov6?.id ?? '',
      receivedCents: 327_218,
      receivedDate: '2026-11-06',
    });

    const before = await owner.paychecksPage({});
    expect(before.checkingMovedCents).toBe(35_805);
    expect(before.schedules).toMatchObject([{ lastReceivedCents: 327_218 }]);

    await owner.markPaycheckReceived({
      id: nov20?.id ?? '',
      receivedCents: 324_860,
      receivedDate: '2026-11-18',
    });
    await owner.unmarkPaycheckReceived({ id: nov20?.id ?? '' });

    expect(await owner.paychecksPage({})).toEqual(before);
  });
});
