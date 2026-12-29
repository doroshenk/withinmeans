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
    'split_settings',
    'dividend_payments',
    'holdings',
    'bills',
    'paychecks',
    'pay_schedules',
    'other_income',
    'recurring_bills',
    'categories',
    'balance_snapshots',
    'accounts',
    'months',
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

/** An owner with a recurring water bill and a biweekly paycheck, November opened. */
async function openNovember() {
  const owner = await caller('sub-owner');
  const category = await owner.createCategory({ name: 'Utilities', colorIndex: 1 });
  await owner.addRecurringBill({
    name: 'Water & sewer',
    estimateCents: 6_800,
    dueDay: 18,
    categoryId: category.id,
    autopay: true,
  });
  await owner.addPaySchedule({
    name: 'Main job',
    frequency: 'biweekly',
    anchorDate: '2026-11-06',
    usualCents: 322_500,
  });
  await openMonth(t.db, OWNER, '2026-11', NOW);
  return owner;
}

describe('P4-02 the Dashboard query', () => {
  it("returns this year's twelve months, January first, with what is not started marked so", async () => {
    const owner = await openNovember();

    const data = await owner.dashboardPage({});

    expect(data.today).toBe('2026-11-18');
    expect(data.year).toBe(2026);
    expect(data.months.map((m) => m.ym)).toEqual(
      Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`),
    );
    expect(data.months.map((m) => m.status)).toEqual([
      ...Array<string>(10).fill('not-started'),
      'open',
      'not-started',
    ]);
  });

  it("gives an open month's bills, paychecks, cards and what moved to checking", async () => {
    const owner = await openNovember();

    const november = (await owner.dashboardPage({})).months[10];

    expect(november?.bills).toEqual([
      { name: 'Water & sewer', estimateCents: 6_800, actualCents: null, kind: 'recurring' },
    ]);
    expect(november?.paychecks).toEqual([
      { expectedCents: 322_500, receivedCents: null },
      { expectedCents: 322_500, receivedCents: null },
    ]);
    expect(november?.otherIncome).toEqual([]);
    expect(november?.cards).toEqual([]);
    expect(november?.checkingMovedCents).toBe(0);
  });

  it('counts one-time income, a bill known only by its actual, a card payment and moves to checking', async () => {
    const owner = await caller('sub-owner');
    const category = await owner.createCategory({ name: 'Utilities', colorIndex: 1 });
    await owner.saveStartingSplits({ preset: 'balanced' });
    await openMonth(t.db, OWNER, '2026-11', NOW);
    await owner.addAccount({ name: 'Checking', type: 'checking', balanceCents: 0 });
    await owner.addOtherIncome({
      date: '2026-11-12',
      source: 'Sale',
      type: 'sale',
      amountCents: 12_000,
    });
    const { id } = await owner.addBill({
      name: 'Alarm',
      amountCents: 2_000,
      dueDate: '2026-11-18',
      categoryId: category.id,
      paid: true,
    });
    await t.db.updateTable('bills').set({ estimate_cents: null }).where('id', '=', id).execute();
    const { id: cardId } = await owner.addCreditCard({
      nickname: 'Store card',
      dueDay: 2,
      usualPlan: 'min',
    });
    await owner.saveCardStatement({
      cardId,
      ym: '2026-11',
      statementCents: 147_160,
      minimumCents: 3_500,
      plannedPaymentCents: 128_417,
    });
    await owner.addHolding({
      ticker: 'YMAX',
      payFrequency: 'weekly',
      sharesMicro: 0,
      priceCents: 1_385,
    });
    await owner.logDividend({ ticker: 'YMAX', date: '2026-11-05', amountCents: 40_000 });
    await owner.checkOffMove({ ym: '2026-11', week: 1, bucket: 'checking', movedCents: 6_000 });

    const data = await owner.dashboardPage({});
    const november = data.months[10];

    expect(november?.otherIncome).toEqual([{ amountCents: 12_000 }]);
    expect(november?.bills).toEqual([
      { name: 'Alarm', estimateCents: 2_000, actualCents: 2_000, kind: 'one_time' },
    ]);
    expect(november?.cards).toEqual([
      { cardId, name: 'Store card', plannedPaymentCents: 128_417, paidCents: null },
    ]);
    expect(november?.checkingMovedCents).toBe(6_000);
    expect(data.payments.map((p) => [p.ticker, p.amountCents])).toEqual([['YMAX', 40_000]]);
    expect(data.settings).toHaveLength(4); // F-04: four income types
  });

  it('leaves a month not started empty: a preview is not money in or out', async () => {
    const owner = await openNovember();

    const december = (await owner.dashboardPage({})).months[11];

    expect(december).toEqual({
      ym: '2026-12',
      status: 'not-started',
      bills: [],
      paychecks: [],
      otherIncome: [],
      cards: [],
      checkingMovedCents: 0,
    });
  });

  it('shows another year, with nothing started in next year', async () => {
    const owner = await openNovember();

    const data = await owner.dashboardPage({ year: 2027 });

    expect(data.year).toBe(2027);
    expect(data.months).toHaveLength(12);
    expect(data.months.every((m) => m.status === 'not-started')).toBe(true);
  });

  it('refuses a year that is not a whole number in range', async () => {
    const owner = await caller('sub-owner');

    await expect(owner.dashboardPage({ year: 1999 })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(owner.dashboardPage({ year: 2026.5 })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('can be read by a view-only member', async () => {
    await openNovember();
    const viewer = await caller('sub-view');

    expect((await viewer.dashboardPage({})).months[10]?.status).toBe('open');
  });

  it("never shows another household's months", async () => {
    await openNovember();
    const other = await caller('sub-other');

    const data = await other.dashboardPage({});

    expect(data.months.every((m) => m.status === 'not-started')).toBe(true);
    expect(data.trades).toEqual([]);
    expect(data.payments).toEqual([]);
    expect(data.settings).toEqual([]);
  });
});
