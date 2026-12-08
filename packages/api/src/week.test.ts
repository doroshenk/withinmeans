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

describe('P4-05 what This week works from (spec §5.13)', () => {
  it('gives the unpaid bills and paychecks with what is needed to mark them', async () => {
    const owner = await caller('sub-owner');
    await owner.addAccount({ name: 'Checking', type: 'checking', balanceCents: 100_000 });
    await owner.addAccount({ name: 'Cash', type: 'cash', balanceCents: 5_000 });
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
    await owner.addPaySchedule({
      name: 'Main job',
      frequency: 'biweekly',
      anchorDate: '2026-11-06',
      usualCents: 322_500,
    });
    const card = await owner.addCreditCard({
      nickname: 'Travel card',
      dueDay: 26,
      usualPlan: 'full',
      statementDay: 5,
    });
    await owner.addCreditCard({ nickname: 'Gas card', dueDay: 27, usualPlan: 'full' });
    await owner.saveCardStatement({
      cardId: card.id,
      ym: '2026-11',
      statementCents: 9_000,
      minimumCents: 3_000,
      plannedPaymentCents: 9_000,
    });

    const week = await owner.weekPage();

    expect(week.today).toBe('2026-11-18');
    const stored = week.bills.find((b) => b.dueDate === '2026-11-01');
    expect(stored).toMatchObject({ name: 'Mortgage', autopay: true, id: expect.any(String) });
    // December is not started, so its mortgage cannot be marked yet.
    expect(week.bills.find((b) => b.dueDate === '2026-12-01')?.id).toBeNull();
    expect(week.paychecks.find((p) => p.expectedDate === '2026-11-20')).toMatchObject({
      id: expect.any(String),
      name: 'Main job',
      expectedCents: 322_500,
    });
    expect(week.cardPayments).toEqual([
      {
        cardId: card.id,
        ym: '2026-11',
        name: 'Travel card',
        dueDate: '2026-11-26',
        plannedCents: 9_000,
        statementCents: 9_000,
      },
    ]);
    expect(week.cards).toEqual(
      expect.arrayContaining([
        { cardId: card.id, name: 'Travel card', statementDay: 5, enteredYms: ['2026-11'] },
        { cardId: expect.any(String), name: 'Gas card', statementDay: null, enteredYms: [] },
      ]),
    );
    expect(week.openLastMonth).toBeNull();
    expect(week.income).toMatchObject({ ym: '2026-11', status: 'open' });
    expect(week.balances).toEqual([
      { name: 'Checking', type: 'checking', balanceDate: '2026-11-18' },
      { name: 'Cash', type: 'cash', balanceDate: '2026-11-18' },
    ]);
  });

  it('changes a card’s statement day', async () => {
    const owner = await caller('sub-owner');
    const gas = (await owner.creditCards()).find((c) => c.nickname === 'Gas card');

    await owner.setCardStatementDay({ id: gas?.id ?? '', statementDay: 21 });

    expect((await owner.weekPage()).cards).toContainEqual(
      expect.objectContaining({ name: 'Gas card', statementDay: 21 }),
    );
  });

  it('names last month only while it is open', async () => {
    const owner = await caller('sub-owner');
    // Before the household's first month, so the API will not open it: write the row.
    await t.db
      .insertInto('months')
      .values({ household_id: H1, ym: '2026-10', started_at: new Date(), closed_at: null })
      .execute();
    expect((await owner.weekPage()).openLastMonth).toBe('2026-10');

    await t.db
      .updateTable('months')
      .set({ status: 'closed' })
      .where('household_id', '=', H1)
      .where('ym', '=', '2026-10')
      .execute();
    expect((await owner.weekPage()).openLastMonth).toBeNull();
  });

  it('can be read by a view-only member, and shows another household nothing', async () => {
    expect((await (await caller('sub-view')).weekPage()).cards).toHaveLength(2);
    expect(await (await caller('sub-other')).weekPage()).toMatchObject({
      bills: [],
      paychecks: [],
      cardPayments: [],
      cards: [],
      balances: [],
    });
  });
});

describe('P4-05 review findings', () => {
  it('previews no past payday in a month not started, and says which months are closed', async () => {
    const owner = await caller('sub-other');
    await owner.addPaySchedule({
      name: 'Job',
      frequency: 'biweekly',
      anchorDate: '2026-11-06',
      usualCents: 100,
    });
    await t.db
      .insertInto('months')
      .values({ household_id: H2, ym: '2026-10', started_at: new Date(), closed_at: new Date() })
      .execute();
    await t.db
      .updateTable('months')
      .set({ status: 'closed' })
      .where('household_id', '=', H2)
      .execute();

    const week = await owner.weekPage();

    expect(week.paychecks.map((p) => p.expectedDate).filter((d) => d < week.today)).toEqual([]);
    expect(week.paychecks).not.toEqual([]);
    expect(week.closedYms).toEqual(['2026-10']);
  });
});
