import { createTestDb, type TestDb } from '@withinmeans/db/testing';
import { fixedClock } from '@withinmeans/domain';
import { Temporal } from 'temporal-polyfill';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createContextFactory } from './context.js';
import { appRouter } from './router.js';
import { captureLogger, fakeIdentityProvider, fakeInviteDeps, fakeVerifier } from './testing.js';

const H1 = '11111111-1111-4111-8111-111111111111';
const U_OWNER = '33333333-3333-4333-8333-333333333333';

const TABLES = [
  'households',
  'months',
  'categories',
  'accounts',
  'balance_snapshots',
  'recurring_bills',
  'bills',
  'pay_schedules',
  'paychecks',
  'other_income',
  'credit_cards',
  'card_statements',
  'holdings',
  'share_trades',
  'option_trades',
  'dividend_payments',
  'split_settings',
  'money_moves',
  'carry_ins',
  'setup_progress',
] as const;

let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  for (const table of [...TABLES, 'memberships', 'users'] as const) {
    if (table !== 'households') await t.db.deleteFrom(table).execute();
  }
  await t.db.deleteFrom('households').execute();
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

async function caller(date: string) {
  const { logger } = captureLogger();
  const ctx = await createContextFactory({
    db: t.db,
    verifier: fakeVerifier,
    logger,
    identityProvider: fakeIdentityProvider(),
    clock: fixedClock(Temporal.Instant.from(`${date}T17:00:00Z`)),
    invites: fakeInviteDeps(),
  })('Bearer good:sub-owner');
  return appRouter.createCaller(ctx);
}

/** November open, with a recurring bill, a biweekly paycheck, a card and splits. */
async function november() {
  const owner = await caller('2026-11-18');
  await owner.startFirstMonth({ choice: 'this' });
  const category = await owner.createCategory({ name: 'Utilities', colorIndex: 1 });
  await owner.addAccount({ name: 'Everyday', type: 'checking', balanceCents: 100_000 });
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
  await owner.addCreditCard({ nickname: 'Card', dueDay: 22, usualPlan: 'full' });
  const all = { savings: 100, checking: 0, reinvest_weekly: 0, reinvest_monthly: 0 };
  await owner.saveSplits({
    applyFrom: 'this',
    splits: { options: all, weekly: all, monthly: all },
  });
}

const everyRow = async () =>
  Object.fromEntries(
    await Promise.all(
      TABLES.map(async (table) => [
        table,
        (await t.db.selectFrom(table).selectAll().execute()).map((r) => JSON.stringify(r)).sort(),
      ]),
    ),
  ) as Record<string, string[]>;

/** Every page and list that can be asked about a month not started. */
async function lookAt(date: string, ym: string) {
  const api = await caller(date);
  const [bills, paychecks, income] = await Promise.all([
    api.billsPage({ ym }),
    api.paychecksPage({ ym }),
    api.incomePage({ ym }),
  ]);
  await api.paychecks({ ym });
  await api.otherIncome({ ym });
  await api.dashboardPage({ year: Number(ym.slice(0, 4)) });
  await api.forecastPage();
  await api.weekPage();
  await api.startMonthPage();
  await api.balancesPage();
  await api.accountsSummary();
  await api.allocationPage();
  await api.holdingsPage();
  await api.optionTrades();
  await api.dividendPayments();
  await api.exportData();
  return { bills, paychecks, income };
}

describe('P4-08 a month not started (spec §5.11)', () => {
  it('Previewing a future month writes nothing to the database', async () => {
    await november();
    const before = await everyRow();

    const { bills, paychecks, income } = await lookAt('2026-11-18', '2027-01');

    expect(await everyRow()).toEqual(before);
    expect([bills.status, paychecks.status, income.status]).toEqual([
      'not-started',
      'not-started',
      'not-started',
    ]);
    // The preview: January's bill at its estimate and its paydays, none of them a stored row.
    expect(bills.bills.map((b) => [b.id, b.name, b.dueDate, b.estimateCents])).toEqual([
      [null, 'Water & sewer', '2027-01-18', 6_800],
    ]);
    expect(paychecks.paychecks.map((p) => [p.id, p.expectedDate])).toEqual([
      [null, '2027-01-01'],
      [null, '2027-01-15'],
      [null, '2027-01-29'],
    ]);
  });

  it('looking at this month before it is started writes nothing either', async () => {
    await november();
    const before = await everyRow();

    const { bills } = await lookAt('2026-12-07', '2026-12');

    expect(await everyRow()).toEqual(before);
    expect(bills.status).toBe('not-started');
    expect(bills.bills).toHaveLength(1);
  });
});
