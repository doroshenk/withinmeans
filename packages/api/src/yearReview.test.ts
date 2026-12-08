import { openMonth } from '@withinmeans/db';
import { createTestDb, type TestDb } from '@withinmeans/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { yearReview } from '@withinmeans/domain';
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
    'share_trades',
    'card_statements',
    'credit_cards',
    'option_trades',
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

/** November open, with a recurring bill, a paycheck, an account, a holding and a card. */
async function household() {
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
  await owner.addAccount({ name: 'Everyday', type: 'checking', balanceCents: 115_000 });
  await owner.addHolding({
    ticker: 'QDTE',
    payFrequency: 'weekly',
    sharesMicro: 10_000_000,
    priceCents: 3_000,
  });
  await owner.saveBrokerageCash({ cashCents: 20_000 });
  const card = await owner.addCreditCard({ nickname: 'Gas card', dueDay: 20, usualPlan: 'full' });
  await owner.saveCardStatement({
    cardId: card.id,
    ym: '2026-11',
    statementCents: 40_000,
    minimumCents: 2_500,
    plannedPaymentCents: 40_000,
  });
  return { owner, categoryId: category.id };
}

describe('P5-02 the Year in review query', () => {
  it("returns this year's months and the year before's", async () => {
    const { owner, categoryId } = await household();

    const data = await owner.yearReviewPage({});

    expect([data.today, data.year]).toEqual(['2026-11-18', 2026]);
    expect(data.months.map((m) => m.ym)).toEqual(
      Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`),
    );
    expect(data.previousMonths.map((m) => m.ym)).toEqual(
      Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`),
    );
    const november = data.months[10];
    expect(november?.status).toBe('open');
    expect(november?.bills).toEqual([
      {
        name: 'Water & sewer',
        estimateCents: 6_800,
        actualCents: null,
        kind: 'recurring',
        categoryId,
      },
    ]);
    expect(november?.paychecks.length).toBeGreaterThan(0);
  });

  it('gives what a projection needs, and the page can be built from it', async () => {
    const { owner, categoryId } = await household();

    const data = await owner.yearReviewPage({});

    expect(data.recurring).toEqual([
      expect.objectContaining({ name: 'Water & sewer', estimateCents: 6_800, categoryId }),
    ]);
    expect(data.schedules).toEqual([expect.objectContaining({ usualCents: 322_500 })]);
    expect(data.categories).toContainEqual({ id: categoryId, name: 'Utilities', colorIndex: 1 });
    const review = yearReview(data);
    expect(review.months.map((m) => [m.ym, m.projected])).toEqual([
      ['2026-11', false],
      ['2026-12', true],
    ]);
  });

  it('gives each account’s balances and what the cards owe', async () => {
    const { owner } = await household();
    const account = await t.db
      .selectFrom('accounts')
      .select('id')
      .where('type', '=', 'checking')
      .executeTakeFirstOrThrow();
    await t.db
      .insertInto('balance_snapshots')
      .values({
        household_id: H1,
        account_id: account.id,
        date: '2025-12-31',
        balance_cents: 105_000,
        note: '',
      })
      .execute();

    const data = await owner.yearReviewPage({});

    expect(data.balances).toEqual([
      { name: 'Everyday', startCents: 105_000, endCents: 115_000 },
      // The household began in November, so it has no January 1 brokerage.
      { name: 'Brokerage', startCents: null, endCents: 50_000 },
    ]);
    expect(data.cardsOwed).toEqual({ startCents: null, endCents: 40_000 });
  });

  it('starts card debt from what was left on last December’s statement', async () => {
    const { owner } = await household();
    const card = await t.db.selectFrom('credit_cards').select('id').executeTakeFirstOrThrow();
    await owner.saveCardStatement({
      cardId: card.id,
      ym: '2025-12',
      statementCents: 9_000,
      minimumCents: 2_500,
      plannedPaymentCents: 9_000,
    });

    const data = await owner.yearReviewPage({});

    expect(data.cardsOwed).toEqual({ startCents: 9_000, endCents: 40_000 });
  });

  it('counts share trades and reinvest moves in the brokerage', async () => {
    const { owner } = await household();
    await owner.recordShareTrade({
      ticker: 'QDTE',
      side: 'buy',
      date: '2026-11-10',
      sharesMicro: 1_000_000,
      priceCents: 2_900,
    });
    await t.db
      .insertInto('money_moves')
      .values(
        (['reinvest_weekly', 'savings'] as const).map((bucket) => ({
          household_id: H1,
          ym: '2026-11',
          week: 1,
          bucket,
          moved_cents: 700,
          done_at: NOW,
          note: '',
        })),
      )
      .execute();

    const data = await owner.yearReviewPage({});

    // 11 shares at $30, $200 cash and the $7 reinvest move. The trade predates the cash entry.
    expect(data.balances[1]).toEqual({ name: 'Brokerage', startCents: null, endCents: 53_700 });
  });

  it('returns another year when asked, with nothing started in it', async () => {
    const { owner } = await household();

    const data = await owner.yearReviewPage({ year: 2025 });

    expect(data.year).toBe(2025);
    expect(data.months.every((m) => m.status === 'not-started')).toBe(true);
    expect(data.previousMonths[0]?.ym).toBe('2024-01');
  });

  it('rejects a year out of range', async () => {
    const { owner } = await household();

    await expect(owner.yearReviewPage({ year: 1999 })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('is open to a view-only member, who is offered no month to start', async () => {
    await household();
    const viewer = await caller('sub-view');

    const data = await viewer.yearReviewPage({});

    expect(data.months[10]?.status).toBe('open');
    expect(data.toStart).toBeNull();
  });

  it("never returns another household's records", async () => {
    await household();
    const other = await caller('sub-other');

    const data = await other.yearReviewPage({});

    expect(data.months.every((m) => m.status === 'not-started')).toBe(true);
    expect([data.recurring, data.schedules, data.categories, data.balances]).toEqual([
      [],
      [],
      [],
      [],
    ]);
    expect(data.cardsOwed).toBeNull();
  });
});
