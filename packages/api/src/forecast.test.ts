import { openMonth } from '@withinmeans/db';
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

const OWNER = { householdId: H1, userId: U_OWNER, role: 'owner' as const };
const OTHER = { householdId: H2, userId: U_OTHER, role: 'owner' as const };
const NOW = new Date('2026-11-18T12:00:00Z');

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

describe('P4-04 what the checking forecast works from (spec §5.8)', () => {
  it('has no balance until there is a checking account', async () => {
    const owner = await caller('sub-owner');

    expect(await owner.forecastPage()).toMatchObject({ balanceCents: null, bills: [] });
  });

  it('gives the expected checking balance and only what hits that account', async () => {
    const owner = await caller('sub-owner');
    await owner.addAccount({
      name: 'Everyday checking',
      type: 'checking',
      balanceCents: 100_000,
    });
    const cash = await owner.addAccount({ name: 'Cash', type: 'cash', balanceCents: 5_000 });
    await owner.setCushion({ cushionCents: 50_000 });
    await owner.seedDefaultCategories({ preset: 'default' });
    const [category] = await owner.categories();
    const categoryId = category?.id ?? '';
    await openMonth(t.db, OWNER, '2026-11', NOW);
    await owner.addRecurringBill({
      name: 'Mortgage',
      estimateCents: 185_000,
      dueDay: 1,
      categoryId,
      autopay: true,
    });
    await owner.addBill({
      name: 'Tire rotation',
      amountCents: 6_000,
      dueDate: '2026-11-24',
      categoryId,
      paid: false,
    });
    // Paid after the balance was entered: already out of the expected balance, so not ahead.
    await owner.addBill({
      name: 'Paid',
      amountCents: 1_000,
      dueDate: '2026-11-17',
      categoryId,
      paid: true,
    });
    // The test clock is behind the database's, which stamped the balance: say "paid after it".
    await t.db
      .updateTable('bills')
      .set({ paid_at: new Date(Date.now() + 60_000) })
      .where('household_id', '=', H1)
      .where('name', '=', 'Paid')
      .execute();
    await owner.addPaySchedule({
      name: 'Main job',
      frequency: 'biweekly',
      anchorDate: '2026-11-06',
      usualCents: 322_500,
    });
    await owner.addPaySchedule({
      name: 'Cash job',
      frequency: 'monthly',
      anchorDate: '2026-11-27',
      usualCents: 2_000,
      accountId: cash.id,
    });
    await owner.addOtherIncome({
      date: '2026-11-19',
      source: 'Refund',
      type: 'refund',
      amountCents: 700,
    });
    await owner.addOtherIncome({
      date: '2026-11-20',
      source: 'Cash sale',
      type: 'sale',
      amountCents: 800,
      accountId: cash.id,
    });
    const card = await owner.addCreditCard({
      nickname: 'Travel card',
      dueDay: 26,
      usualPlan: 'full',
    });
    await owner.addCreditCard({ nickname: 'Gas card', dueDay: 27, usualPlan: 'full' });
    await owner.saveCardStatement({
      cardId: card.id,
      ym: '2026-11',
      statementCents: 9_000,
      minimumCents: 3_000,
      plannedPaymentCents: 9_000,
    });

    const data = await owner.forecastPage();

    expect(data).toMatchObject({
      today: '2026-11-18',
      balanceCents: 99_000,
      cushionCents: 50_000,
      cards: [
        {
          name: 'Travel card',
          dueDate: '2026-11-26',
          plannedCents: 9_000,
          statementCents: 9_000,
        },
      ],
      move: null,
      missingCards: ['Gas card'],
    });
    expect(data.bills.map((b) => [b.name, b.dueDate, b.preview ?? false]).sort()).toEqual([
      // November's mortgage is overdue and unpaid; December is not started, so it is a preview.
      ['Mortgage', '2026-11-01', false],
      ['Mortgage', '2026-12-01', true],
      ['Tire rotation', '2026-11-24', false],
    ]);
    expect(data.deposits.map((d) => [d.kind, d.name, d.date])).toEqual(
      expect.arrayContaining([
        ['paycheck', 'Main job', '2026-11-20'],
        ['paycheck', 'Main job', '2026-12-04'],
        ['income', 'Refund', '2026-11-19'],
      ]),
    );
    expect(data.deposits.filter((d) => d.name !== 'Main job' && d.name !== 'Refund')).toEqual([]);
  });

  it('uses the stored bills of a next month that is started', async () => {
    const owner = await caller('sub-owner');
    await openMonth(t.db, OWNER, '2026-12', NOW);

    const december = (await owner.forecastPage()).bills.filter((b) => b.dueDate >= '2026-12-01');

    expect(december).toMatchObject([{ name: 'Mortgage', amountCents: 185_000 }]);
    expect(december[0]?.preview).toBeUndefined();
  });

  it('can be read by a view-only member, and shows another household nothing', async () => {
    expect((await (await caller('sub-view')).forecastPage()).balanceCents).toBe(99_000);
    expect(await (await caller('sub-other')).forecastPage()).toMatchObject({
      balanceCents: null,
      bills: [],
      cards: [],
      deposits: [],
    });
  });

  it('leaves out a received paycheck and a paid card, and keeps a closed month out', async () => {
    const owner = await caller('sub-owner');
    const [payday] = await owner
      .paychecks({ ym: '2026-11' })
      .then((rows) => rows.filter((p) => p.expectedDate === '2026-11-20'));
    await owner.markPaycheckReceived({
      id: payday?.id ?? '',
      receivedCents: 322_500,
      receivedDate: '2026-11-18',
    });
    const [card] = (await owner.creditCards()).filter((c) => c.nickname === 'Travel card');
    await owner.markCardPaid({ cardId: card?.id ?? '', ym: '2026-11', paidCents: 9_000 });
    await t.db
      .updateTable('months')
      .set({ status: 'closed' })
      .where('household_id', '=', H1)
      .where('ym', '=', '2026-11')
      .execute();

    const data = await owner.forecastPage();

    expect(data.cards).toEqual([]);
    expect(data.deposits.filter((d) => d.date === '2026-11-20')).toEqual([]);
    expect(data.bills.filter((b) => b.dueDate < '2026-12-01')).toEqual([]);
  });
});

describe('P4-04 review findings', () => {
  const ownerOfTwo = () => caller('sub-other');

  it('counts a one-time bill in a month that is not started, and an overdue one', async () => {
    const owner = await ownerOfTwo();
    await owner.addAccount({ name: 'Checking', type: 'checking', balanceCents: 100_000 });
    await owner.seedDefaultCategories({ preset: 'default' });
    const [category] = await owner.categories();
    const categoryId = category?.id ?? '';
    const bill = { amountCents: 80_000, categoryId, paid: false };
    await owner.addBill({ ...bill, name: 'Roof', dueDate: '2026-12-03' });
    await owner.addBill({ ...bill, name: 'Overdue', dueDate: '2026-11-10' });

    const { bills } = await owner.forecastPage();

    expect(bills.map((b) => [b.name, b.preview ?? false]).sort()).toEqual([
      ['Overdue', false],
      ['Roof', false],
    ]);
  });

  it('keeps last month’s unpaid card payment until there is a newer statement', async () => {
    const owner = await ownerOfTwo();
    const statement = { ym: '2026-10', minimumCents: 3_000 };
    const owed = await owner.addCreditCard({ nickname: 'Owed', dueDay: 28, usualPlan: 'full' });
    const newer = await owner.addCreditCard({ nickname: 'Newer', dueDay: 28, usualPlan: 'full' });
    for (const card of [owed, newer]) {
      await owner.saveCardStatement({
        ...statement,
        cardId: card.id,
        statementCents: 50_000,
        plannedPaymentCents: 50_000,
      });
    }
    await owner.saveCardStatement({
      cardId: newer.id,
      ym: '2026-11',
      statementCents: 60_000,
      minimumCents: 3_000,
      plannedPaymentCents: 60_000,
    });

    const data = await owner.forecastPage();

    expect(data.cards.map((c) => [c.name, c.dueDate, c.plannedCents]).sort()).toEqual([
      ['Newer', '2026-11-28', 60_000],
      ['Owed', '2026-10-28', 50_000],
    ]);
    // December has no statements, and a card due by Dec 14 would be paid in the days shown.
    expect(data.nextCardsMissing).toBe(false);
    await owner.addCreditCard({ nickname: 'Early', dueDay: 3, usualPlan: 'full' });
    expect((await owner.forecastPage()).nextCardsMissing).toBe(true);
  });

  it('counts a paycheck marked received with a date still to come', async () => {
    const owner = await ownerOfTwo();
    await openMonth(t.db, OTHER, '2026-11', NOW);
    await owner.addPaySchedule({
      name: 'Job',
      frequency: 'biweekly',
      anchorDate: '2026-11-06',
      usualCents: 322_500,
    });
    const [payday] = (await owner.paychecks({ ym: '2026-11' })).filter(
      (p) => p.expectedDate === '2026-11-20',
    );
    await owner.markPaycheckReceived({
      id: payday?.id ?? '',
      receivedCents: 320_000,
      receivedDate: '2026-11-20',
    });

    const { deposits } = await owner.forecastPage();

    expect(deposits.filter((d) => d.date === '2026-11-20')).toEqual([
      { kind: 'paycheck', name: 'Job', date: '2026-11-20', amountCents: 320_000, received: true },
    ]);
  });
});
