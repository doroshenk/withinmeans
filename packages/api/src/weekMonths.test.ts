import { fixedClock } from '@withinmeans/domain';
import { createTestDb, type TestDb } from '@withinmeans/db/testing';
import { Temporal } from 'temporal-polyfill';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createContextFactory } from './context.js';
import { appRouter } from './router.js';
import { captureLogger, fakeIdentityProvider, fakeInviteDeps, fakeVerifier } from './testing.js';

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

async function caller(sub: string, now = '2026-12-07T12:00:00Z') {
  const { logger } = captureLogger();
  const ctx = await createContextFactory({
    db: t.db,
    verifier: fakeVerifier,
    logger,
    identityProvider: fakeIdentityProvider(),
    clock: fixedClock(Temporal.Instant.from(now)),
    invites: fakeInviteDeps(),
  })(`Bearer good:${sub}`);
  return appRouter.createCaller(ctx);
}

describe('P4-09 the pages follow the week’s month', () => {
  const LATE = '2026-12-29T12:00:00Z';

  it('shows January as this month from Dec 28', async () => {
    const owner = await caller('sub-owner', LATE);

    expect((await owner.billsPage({})).ym).toBe('2027-01');
    expect((await owner.incomePage({})).ym).toBe('2027-01');
    expect((await owner.paychecksPage({})).ym).toBe('2027-01');
    expect((await owner.dashboardPage({})).year).toBe(2027);
  });

  it('counts money dated Nov 30 in December', async () => {
    const owner = await caller('sub-owner');
    await owner.addOtherIncome({
      date: '2026-11-30',
      source: 'Sale',
      type: 'sale',
      amountCents: 700,
    });

    expect((await owner.billsPage({ ym: '2026-12' })).otherIncome).toHaveLength(1);
    expect((await owner.billsPage({ ym: '2026-11' })).otherIncome).toHaveLength(0);
  });

  it('gives each month one bill of a recurring bill due on the 28th', async () => {
    const owner = await caller('sub-owner');
    await owner.seedDefaultCategories({ preset: 'default' });
    const [category] = await owner.categories();
    await owner.addRecurringBill({
      name: 'Streaming',
      estimateCents: 100,
      dueDay: 28,
      categoryId: category?.id ?? '',
      autopay: true,
    });
    await owner.openMonth({ ym: '2026-12' });
    await owner.openMonth({ ym: '2027-01' });

    const dates = async (ym: string) => (await owner.billsPage({ ym })).bills.map((b) => b.dueDate);

    expect(await dates('2026-12')).toEqual(['2026-12-28']);
    expect(await dates('2027-01')).toEqual(['2027-01-28']);
  });
});
