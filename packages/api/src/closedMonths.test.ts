import { createTestDb, type TestDb } from '@withinmeans/db/testing';
import { fixedClock } from '@withinmeans/domain';
import { Temporal } from 'temporal-polyfill';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createContextFactory } from './context.js';
import { appRouter } from './router.js';
import { captureLogger, fakeIdentityProvider, fakeInviteDeps, fakeVerifier } from './testing.js';

/**
 * Spec §5.11: closed months are read-only. Every write procedure is in the table below, aimed at a
 * closed November as best it can be. A new one fails the completeness test until it is added.
 */
const H1 = '11111111-1111-4111-8111-111111111111';
const U_OWNER = '33333333-3333-4333-8333-333333333333';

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
    'option_trades',
    'share_trades',
    'holdings',
    'card_statements',
    'credit_cards',
    'other_income',
    'bills',
    'paychecks',
    'pay_schedules',
    'recurring_bills',
    'categories',
    'balance_snapshots',
    'accounts',
    'invites',
    'setup_progress',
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

type Api = Awaited<ReturnType<typeof caller>>;

const all = { savings: 100, checking: 0, reinvest_weekly: 0, reinvest_monthly: 0 };
const splits = { options: all, weekly: all, monthly: all };

/** A November with something of every kind in it, then closed by Start December. */
async function closedNovember() {
  const before = await caller('2026-11-18');
  await before.startFirstMonth({ choice: 'this' });
  const category = await before.createCategory({ name: 'Utilities', colorIndex: 1 });
  const other = await before.createCategory({ name: 'Other', colorIndex: 2 });
  const account = await before.addAccount({
    name: 'Everyday',
    type: 'checking',
    balanceCents: 100_000,
  });
  const recurring = await before.addRecurringBill({
    name: 'Water',
    estimateCents: 6_800,
    dueDay: 18,
    categoryId: category.id,
    autopay: false,
  });
  const schedule = await before.addPaySchedule({
    name: 'Main job',
    frequency: 'biweekly',
    anchorDate: '2026-11-06',
    usualCents: 322_500,
  });
  const bill = await before.addBill({
    name: 'Tires',
    amountCents: 6_000,
    dueDate: '2026-11-16',
    categoryId: category.id,
    paid: true,
  });
  const income = await before.addOtherIncome({
    date: '2026-11-10',
    source: 'Sale',
    type: 'sale',
    amountCents: 1_000,
  });
  const card = await before.addCreditCard({ nickname: 'Card', dueDay: 22, usualPlan: 'full' });
  await before.saveCardStatement({
    cardId: card.id,
    ym: '2026-11',
    statementCents: 5_000,
    minimumCents: 1_000,
    plannedPaymentCents: 5_000,
  });
  await before.saveSplits({ applyFrom: 'this', splits });
  const holding = await before.addHolding({
    ticker: 'YMAX',
    payFrequency: 'daily',
    sharesMicro: 10_000_000,
    priceCents: 1_385,
  });
  const dividend = await before.logDividend({
    ticker: 'YMAX',
    date: '2026-11-17',
    amountCents: 1_420,
  });
  const trade = await before.logOptionTrade({
    ticker: 'YMAX',
    kind: 'put',
    strikeCents: 1_000,
    expiration: '2026-11-20',
    contracts: 1,
    openDate: '2026-11-10',
    premiumCents: 500,
  });
  await before.checkOffMove({ ym: '2026-11', week: 2, bucket: 'savings' });
  const [payday] = await before.paychecks({ ym: '2026-11' });

  const api = await caller('2026-11-30');
  const waiting = (await api.startMonthPage()).start;
  await api.startMonth({
    from: '2026-11',
    bills: (waiting?.bills ?? []).map((b) => ({ id: b.id, choice: 'paid' as const })),
    paychecks: (waiting?.paychecks ?? []).map((p) => ({
      id: p.id,
      choice: 'received' as const,
      receivedCents: p.expectedCents,
      receivedDate: p.expectedDate,
    })),
  });
  return {
    api,
    ids: {
      category: category.id,
      other: other.id,
      account: account.id,
      recurring: recurring.id,
      schedule: schedule.id,
      bill: bill.id,
      income: income.id,
      card: card.id,
      dividend: dividend.id,
      trade: trade.id,
      payday: payday?.id ?? '',
      holding: holding.id,
    },
  };
}

type Ids = Awaited<ReturnType<typeof closedNovember>>['ids'];

/** Everything that is November's, as stored. */
async function november(): Promise<string> {
  const rows = async (table: string, where: (row: Record<string, unknown>) => boolean) =>
    (
      await t.db
        .selectFrom(table as 'bills')
        .selectAll()
        .execute()
    )
      .filter((r) => where(r as unknown as Record<string, unknown>))
      .map((r) => JSON.stringify(r))
      .sort();
  const dated = (key: string) => (r: Record<string, unknown>) =>
    String(r[key]) >= '2026-11-01' && String(r[key]) <= '2026-11-29';
  const ofMonth = (r: Record<string, unknown>) => r['ym'] === '2026-11';
  return JSON.stringify([
    await rows('months', ofMonth),
    await rows('bills', ofMonth),
    await rows('paychecks', dated('expected_date')),
    await rows('other_income', dated('date')),
    await rows('dividend_payments', dated('date')),
    await rows('option_trades', dated('open_date')),
    await rows('card_statements', ofMonth),
    await rows('money_moves', ofMonth),
    await rows('split_settings', (r) => String(r['effective_ym']) <= '2026-11'),
  ]);
}

type Row = [
  name: string,
  expected: 'ok' | 'CONFLICT' | 'any',
  run: (api: Api, ids: Ids) => Promise<unknown>,
];

const bill = (ids: Ids) => ({
  id: ids.bill,
  name: 'Changed',
  amountCents: 1,
  dueDate: '2026-11-16',
  categoryId: ids.category,
});
const novemberTrade = {
  ticker: 'YMAX',
  kind: 'put' as const,
  strikeCents: 1_000,
  expiration: '2026-12-18',
  contracts: 1,
  openDate: '2026-11-12',
  premiumCents: 100,
};
const move = { ym: '2026-11', week: 2 as const, bucket: 'savings' as const };

const TABLE: Row[] = [
  // Aimed at something that is November's: refused.
  ['addBill', 'CONFLICT', (a, i) => a.addBill({ ...bill(i), amountCents: 100, paid: false })],
  ['updateBill', 'CONFLICT', (a, i) => a.updateBill(bill(i))],
  ['setBillPaid', 'CONFLICT', (a, i) => a.setBillPaid({ id: i.bill, paid: false })],
  ['removeBill', 'CONFLICT', (a, i) => a.removeBill({ id: i.bill })],
  [
    'addOtherIncome',
    'CONFLICT',
    (a) => a.addOtherIncome({ date: '2026-11-12', source: 'x', type: 'sale', amountCents: 1 }),
  ],
  ['removeOtherIncome', 'CONFLICT', (a, i) => a.removeOtherIncome({ id: i.income })],
  [
    'markPaycheckReceived',
    'CONFLICT',
    (a, i) =>
      a.markPaycheckReceived({ id: i.payday, receivedCents: 1, receivedDate: '2026-11-06' }),
  ],
  ['unmarkPaycheckReceived', 'CONFLICT', (a, i) => a.unmarkPaycheckReceived({ id: i.payday })],
  [
    'saveCardStatement',
    'CONFLICT',
    (a, i) =>
      a.saveCardStatement({
        cardId: i.card,
        ym: '2026-11',
        statementCents: 1,
        minimumCents: 0,
        plannedPaymentCents: 1,
      }),
  ],
  [
    'markCardPaid',
    'CONFLICT',
    (a, i) => a.markCardPaid({ cardId: i.card, ym: '2026-11', paidCents: 1 }),
  ],
  ['unmarkCardPaid', 'CONFLICT', (a, i) => a.unmarkCardPaid({ cardId: i.card, ym: '2026-11' })],
  ['logOptionTrade', 'CONFLICT', (a) => a.logOptionTrade(novemberTrade)],
  ['expireOptionTrade', 'CONFLICT', (a, i) => a.expireOptionTrade({ id: i.trade })],
  [
    'closeOptionTrade',
    'CONFLICT',
    (a, i) => a.closeOptionTrade({ id: i.trade, date: '2026-11-19', costCents: 1 }),
  ],
  [
    'rollOptionTrade',
    'CONFLICT',
    (a, i) =>
      a.rollOptionTrade({
        id: i.trade,
        date: '2026-11-19',
        costCents: 1,
        strikeCents: 1_000,
        expiration: '2026-12-18',
        contracts: 1,
        premiumCents: 100,
      }),
  ],
  [
    'assignOptionTrade',
    'CONFLICT',
    (a, i) => a.assignOptionTrade({ id: i.trade, date: '2026-11-19' }),
  ],
  ['removeOptionTrade', 'CONFLICT', (a, i) => a.removeOptionTrade({ id: i.trade })],
  [
    'logDividend',
    'CONFLICT',
    (a) => a.logDividend({ ticker: 'YMAX', date: '2026-11-18', amountCents: 1 }),
  ],
  [
    'saveDividendWeek',
    'CONFLICT',
    (a) =>
      a.saveDividendWeek({
        ticker: 'YMAX',
        weekOf: '2026-11-16',
        amounts: [1, 1, null, null, null],
      }),
  ],
  ['removeDividend', 'CONFLICT', (a, i) => a.removeDividend({ id: i.dividend })],
  ['checkOffMove', 'CONFLICT', (a) => a.checkOffMove({ ...move, week: 3 })],
  [
    'applyMoveSuggestion',
    'CONFLICT',
    (a) => a.applyMoveSuggestion({ ym: '2026-11', week: 3, bucket: 'reinvest_weekly' }),
  ],
  ['uncheckMove', 'CONFLICT', (a) => a.uncheckMove(move)],
  ['startMonth', 'CONFLICT', (a) => a.startMonth({ from: '2026-11', bills: [], paychecks: [] })],
  ['lockMonth', 'CONFLICT', (a) => a.lockMonth({ ym: '2026-11' })],
  // Reaches into many months or none: it works, and November stays as it was.
  [
    'invitePartner',
    'ok',
    (a) => a.invitePartner({ name: 'Pat', email: 'pat@example.test', role: 'view' }),
  ],
  [
    'resendInvite',
    'ok',
    async (a) => {
      const sent = await a.invitePartner({ name: 'Pat', email: 'pat@example.test', role: 'view' });
      return a.resendInvite({ inviteId: sent.id });
    },
  ],
  ['saveSetupStep', 'ok', (a) => a.saveSetupStep({ step: 3, status: 'done' })],
  ['startFirstMonth', 'any', (a) => a.startFirstMonth({ choice: 'this' })],
  ['seedDefaultCategories', 'ok', (a) => a.seedDefaultCategories({ preset: 'default' })],
  ['createCategory', 'ok', (a) => a.createCategory({ name: 'New', colorIndex: 3 })],
  ['renameCategory', 'ok', (a, i) => a.renameCategory({ id: i.category, name: 'Renamed' })],
  ['recolorCategory', 'ok', (a, i) => a.recolorCategory({ id: i.category, colorIndex: 4 })],
  ['deleteCategory', 'ok', (a, i) => a.deleteCategory({ id: i.category, moveToId: i.other })],
  ['addAccount', 'ok', (a) => a.addAccount({ name: 'Rainy', type: 'savings', balanceCents: 1 })],
  ['removeAccount', 'any', (a, i) => a.removeAccount({ id: i.account })],
  ['setCushion', 'ok', (a) => a.setCushion({ cushionCents: 5 })],
  [
    'addRecurringBill',
    'ok',
    (a, i) =>
      a.addRecurringBill({
        name: 'Alarm',
        estimateCents: 1,
        dueDay: 3,
        categoryId: i.category,
        autopay: false,
      }),
  ],
  ['removeRecurringBill', 'ok', (a, i) => a.removeRecurringBill({ id: i.recurring })],
  [
    'updateRecurringBill',
    'ok',
    (a, i) =>
      a.updateRecurringBill({
        id: i.recurring,
        name: 'Changed',
        estimateCents: 9,
        dueDay: 4,
        categoryId: i.other,
        autopay: true,
      }),
  ],
  ['endRecurringBill', 'ok', (a, i) => a.endRecurringBill({ id: i.recurring })],
  [
    'restartRecurringBill',
    'ok',
    async (a, i) => {
      await a.endRecurringBill({ id: i.recurring });
      return a.restartRecurringBill({ id: i.recurring });
    },
  ],
  [
    'addPaySchedule',
    'ok',
    (a) =>
      a.addPaySchedule({
        name: 'Side',
        frequency: 'weekly',
        anchorDate: '2026-11-06',
        usualCents: 1,
      }),
  ],
  [
    'updatePaySchedule',
    'ok',
    (a, i) =>
      a.updatePaySchedule({
        id: i.schedule,
        name: 'Changed',
        frequency: 'biweekly',
        anchorDate: '2026-11-05',
        usualCents: 9,
      }),
  ],
  ['stopPaySchedule', 'ok', (a, i) => a.stopPaySchedule({ id: i.schedule })],
  [
    'restartPaySchedule',
    'ok',
    async (a, i) => {
      await a.stopPaySchedule({ id: i.schedule });
      return a.restartPaySchedule({ id: i.schedule });
    },
  ],
  ['removePaySchedule', 'any', (a, i) => a.removePaySchedule({ id: i.schedule })],
  [
    'addCreditCard',
    'ok',
    (a) => a.addCreditCard({ nickname: 'Gas', dueDay: 5, usualPlan: 'full' }),
  ],
  ['removeCreditCard', 'ok', (a, i) => a.removeCreditCard({ id: i.card })],
  ['setCardStatementDay', 'ok', (a, i) => a.setCardStatementDay({ id: i.card, statementDay: 3 })],
  [
    'addHolding',
    'ok',
    (a) => a.addHolding({ ticker: 'QDTE', payFrequency: 'weekly', sharesMicro: 1, priceCents: 1 }),
  ],
  ['updateHolding', 'ok', (a, i) => a.updateHolding({ id: i.holding, priceCents: 2_000 })],
  ['removeHolding', 'any', (a, i) => a.removeHolding({ id: i.holding })],
  [
    'recordShareTrade',
    'ok',
    (a) =>
      a.recordShareTrade({
        ticker: 'YMAX',
        side: 'buy',
        date: '2026-11-12',
        sharesMicro: 1_000_000,
        priceCents: 1_385,
      }),
  ],
  ['saveBrokerageCash', 'ok', (a) => a.saveBrokerageCash({ cashCents: 5 })],
  [
    'updateBalance',
    'ok',
    (a, i) => a.updateBalance({ accountId: i.account, date: '2026-11-30', balanceCents: 5 }),
  ],
  ['saveSplits', 'ok', (a) => a.saveSplits({ applyFrom: 'this', splits })],
  ['saveStartingSplits', 'CONFLICT', (a) => a.saveStartingSplits({ preset: 'balanced' })],
];

/** Unlock is the way to change a closed month, so it is the one that may. */
const REOPENS = 'unlockMonth';
const PUBLIC_MUTATIONS = ['signUp', 'acceptInvite'];

describe('P4-07 every write procedure rejects changes to a closed month', () => {
  it('lists every write procedure', () => {
    const procedures = appRouter._def.procedures as unknown as Record<
      string,
      { _def: { type: string } }
    >;
    const writes = Object.entries(procedures)
      .filter(([, p]) => p._def.type === 'mutation')
      .map(([name]) => name)
      .filter((name) => !PUBLIC_MUTATIONS.includes(name))
      .sort();
    expect([...TABLE.map(([name]) => name), REOPENS].sort()).toEqual(writes);
  });

  it.each(TABLE)('%s leaves a closed month as it was (%s)', async (_name, expected, run) => {
    const { api, ids } = await closedNovember();
    const before = await november();

    const attempt = run(api, ids);
    if (expected === 'CONFLICT') await expect(attempt).rejects.toMatchObject({ code: 'CONFLICT' });
    else if (expected === 'ok') await attempt;
    else await attempt.catch(() => {});

    expect(await november()).toBe(before);
  });
});

describe('P4-07 Unlock and Lock on the pages', () => {
  it('shows a closed month, then an unlocked one with nothing to start, then closed again', async () => {
    const { api, ids } = await closedNovember();
    const page = () => api.billsPage({ ym: '2026-11' });
    expect(await page()).toMatchObject({ status: 'closed', unlocked: false });

    await api.unlockMonth({ ym: '2026-11' });

    expect(await page()).toMatchObject({ status: 'open', unlocked: true, toStart: null });
    expect((await api.startMonthPage()).start).toBeNull();
    await api.logDividend({ ticker: 'YMAX', date: '2026-11-18', amountCents: 500 });
    const carried = (await api.incomePage({ ym: '2026-12' })).carryIn.savings;
    await api.lockMonth({ ym: '2026-11' });

    expect(await page()).toMatchObject({ status: 'closed', unlocked: false });
    expect((await api.incomePage({ ym: '2026-12' })).carryIn.savings).toBe(carried + 500);
    // A deleted category is still named on the closed month it was used in.
    await api.deleteCategory({ id: ids.category, moveToId: ids.other });
    expect((await page()).categories).toContainEqual(
      expect.objectContaining({ id: ids.category, name: 'Utilities', archived: true }),
    );
  });
});
