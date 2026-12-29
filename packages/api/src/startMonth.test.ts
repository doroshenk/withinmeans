import { openMonth } from '@withinmeans/db';
import { createTestDb, type TestDb } from '@withinmeans/db/testing';
import { fixedClock } from '@withinmeans/domain';
import { Temporal } from 'temporal-polyfill';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createContextFactory } from './context.js';
import { appRouter } from './router.js';
import { captureLogger, fakeIdentityProvider, fakeInviteDeps, fakeVerifier } from './testing.js';

const H1 = '11111111-1111-4111-8111-111111111111';
const U_OWNER = '33333333-3333-4333-8333-333333333333';
const U_VIEW = '44444444-4444-4444-8444-444444444444';
const OWNER = { householdId: H1, userId: U_OWNER, role: 'owner' as const };
const NOW = new Date('2026-11-01T12:00:00Z');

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
    'split_settings',
    'dividend_payments',
    'holdings',
    'card_statements',
    'credit_cards',
    'bills',
    'paychecks',
    'pay_schedules',
    'recurring_bills',
    'categories',
    'months',
    'memberships',
    'users',
    'households',
  ] as const) {
    await t.db.deleteFrom(table).execute();
  }
  await t.db
    .insertInto('households')
    .values({
      id: H1,
      name: 'One',
      mode: 'duo',
      timezone: 'America/New_York',
      first_month: '2026-11',
    })
    .execute();
  await t.db
    .insertInto('users')
    .values([
      { id: U_OWNER, email: 'owner@example.test', name: 'Olive', cognito_sub: 'sub-owner' },
      { id: U_VIEW, email: 'view@example.test', name: 'Vic', cognito_sub: 'sub-view' },
    ])
    .execute();
  await t.db
    .insertInto('memberships')
    .values([
      { household_id: H1, user_id: U_OWNER, role: 'owner' },
      { household_id: H1, user_id: U_VIEW, role: 'view' },
    ])
    .execute();
});

async function caller(date: string, sub = 'sub-owner') {
  const { logger } = captureLogger();
  const ctx = await createContextFactory({
    db: t.db,
    verifier: fakeVerifier,
    logger,
    identityProvider: fakeIdentityProvider(),
    clock: fixedClock(Temporal.Instant.from(`${date}T17:00:00Z`)),
    invites: fakeInviteDeps(),
  })(`Bearer good:${sub}`);
  return appRouter.createCaller(ctx);
}

/** November as it stands on Monday Nov 30: opened, with a card balance partly paid. */
async function november() {
  const owner = await caller('2026-11-18');
  const category = await owner.createCategory({ name: 'Utilities', colorIndex: 1 });
  await owner.addRecurringBill({
    name: 'Water & sewer',
    estimateCents: 6_800,
    dueDay: 18,
    categoryId: category.id,
    autopay: false,
  });
  await owner.addPaySchedule({
    name: 'Main job',
    frequency: 'biweekly',
    anchorDate: '2026-11-06',
    usualCents: 322_500,
  });
  await openMonth(t.db, OWNER, '2026-11', NOW);
  const all = { savings: 100, checking: 0, reinvest_weekly: 0, reinvest_monthly: 0 };
  await owner.saveSplits({
    applyFrom: 'this',
    splits: { options: all, weekly: all, monthly: all },
  });
  await owner.addHolding({
    ticker: 'YMAX',
    payFrequency: 'weekly',
    sharesMicro: 10_000_000,
    priceCents: 1_385,
  });
  await owner.logDividend({ ticker: 'YMAX', date: '2026-11-17', amountCents: 1_420 });
  const card = await owner.addCreditCard({ nickname: 'Everyday', dueDay: 22, usualPlan: 'full' });
  await owner.addCreditCard({ nickname: 'Gas', dueDay: 5, usualPlan: 'full' });
  await owner.saveCardStatement({
    cardId: card.id,
    ym: '2026-11',
    statementCents: 147_160,
    minimumCents: 3_500,
    plannedPaymentCents: 128_417,
  });
  await owner.markCardPaid({ cardId: card.id, ym: '2026-11', paidCents: 128_417 });
}

describe('P4-06 the Start flow', () => {
  it('offers nothing while November is still running', async () => {
    await november();

    const owner = await caller('2026-11-29');

    expect(await owner.startMonthPage()).toEqual({ today: '2026-11-29', start: null });
    expect((await owner.billsPage({})).toStart).toBeNull();
    expect((await owner.dashboardPage({})).toStart).toBeNull();
  });

  it('shows what to wrap up, what carries over and what December gets', async () => {
    await november();

    const owner = await caller('2026-11-30');
    const { start } = await owner.startMonthPage();

    expect(start).toMatchObject({
      from: '2026-11',
      to: '2026-12',
      bills: [{ name: 'Water & sewer', dueDate: '2026-11-18', amountCents: 6_800 }],
      cardsMissing: ['Gas'],
      weeksNotMoved: [3, 4],
      carryOut: { savings: 1_420, checking: 0, reinvest_weekly: 0, reinvest_monthly: 0 },
      carryOutCents: 1_420,
      cardsCarried: [{ nickname: 'Everyday', cents: 18_743 }],
      nextBills: [{ name: 'Water & sewer', dueDate: '2026-12-18', amountCents: 6_800 }],
    });
    expect(start?.paychecks.map((p) => p.expectedDate)).toEqual(['2026-11-06', '2026-11-20']);
    expect(start?.nextPaychecks.map((p) => p.expectedDate)).toEqual(['2026-12-04', '2026-12-18']);
    expect(start?.splits?.weekly.savings).toBe(100);
    expect((await owner.billsPage({})).toStart).toEqual({ from: '2026-11', to: '2026-12' });
    expect((await owner.dashboardPage({})).toStart).toEqual({ from: '2026-11', to: '2026-12' });
  });

  it('T24: Start December closes November and sets December up', async () => {
    await november();
    const owner = await caller('2026-11-30');
    const water = (await owner.startMonthPage()).start?.bills[0]?.id ?? '';

    await expect(
      owner.startMonth({ from: '2026-11', bills: [{ id: water, choice: 'paid' }], paychecks: [] }),
    ).resolves.toEqual({ from: '2026-11', to: '2026-12' });

    expect((await owner.billsPage({ ym: '2026-11' })).status).toBe('closed');
    const december = await owner.billsPage({ ym: '2026-12' });
    expect(december.status).toBe('open');
    expect(december.bills.map((b) => b.name)).toEqual(['Water & sewer']);
    expect((await owner.incomePage({ ym: '2026-12' })).carryIn.savings).toBe(1_420);
    expect((await owner.startMonthPage()).start).toBeNull();
  });

  it('F-04: carries reinvest quarterly into the next month', async () => {
    await november();
    const owner = await caller('2026-11-30');
    await owner.addHolding({
      ticker: 'KO',
      payFrequency: 'quarterly',
      sharesMicro: 1_000_000,
      priceCents: 6_000,
    });
    await owner.logDividend({ ticker: 'KO', date: '2026-11-17', amountCents: 4_850 });
    const water = (await owner.startMonthPage()).start?.bills[0]?.id ?? '';

    await owner.startMonth({
      from: '2026-11',
      bills: [{ id: water, choice: 'paid' }],
      paychecks: [],
    });

    // Quarterly dividends go all to reinvest quarterly until other splits are saved.
    expect((await owner.incomePage({ ym: '2026-12' })).carryIn.reinvest_quarterly).toBe(4_850);
  });

  it('shows what December holds when it was opened early', async () => {
    await november();
    await openMonth(t.db, OWNER, '2026-12', NOW);

    const { start } = await (await caller('2026-11-30')).startMonthPage();

    expect(start?.nextBills).toEqual([
      { name: 'Water & sewer', dueDate: '2026-12-18', amountCents: 6_800 },
    ]);
    expect(start?.nextPaychecks.map((p) => [p.scheduleName, p.frequency, p.expectedDate])).toEqual([
      ['Main job', 'biweekly', '2026-12-04'],
      ['Main job', 'biweekly', '2026-12-18'],
    ]);
  });

  it('carries the carry-in through when there are no splits', async () => {
    await openMonth(t.db, OWNER, '2026-11', NOW);
    await t.db
      .insertInto('carry_ins')
      .values({ household_id: H1, ym: '2026-11', bucket: 'checking', amount_cents: 1_240 })
      .execute();

    const { start } = await (await caller('2026-11-30')).startMonthPage();

    expect(start).toMatchObject({ splits: null, weeksNotMoved: [], carryOutCents: 1_240 });
    expect(start?.carryOut.checking).toBe(1_240);
  });

  it('refuses a month that is not the one to wrap up', async () => {
    await november();
    const owner = await caller('2026-11-30');

    await expect(
      owner.startMonth({ from: '2026-10', bills: [], paychecks: [] }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('shows a view-only member nothing to start from the pages', async () => {
    await november();

    const viewer = await caller('2026-11-30', 'sub-view');

    expect((await viewer.billsPage({})).toStart).toBeNull();
    expect((await viewer.dashboardPage({})).toStart).toBeNull();
  });
});
