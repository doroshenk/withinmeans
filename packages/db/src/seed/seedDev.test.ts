import {
  brokerageSummary,
  cardCashflow,
  cardMonthRows,
  kept,
  moneyIn,
  moneyOut,
  SPLIT_PRESETS,
  splitSetFor,
  type MonthCashflow,
} from '@withinmeans/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { HouseholdContext } from '../context.js';
import { accounts } from '../repos/accounts.js';
import { bankBalances } from '../repos/bankBalances.js';
import { bills } from '../repos/bills.js';
import { brokerage } from '../repos/brokerage.js';
import { cardStatements } from '../repos/cardStatements.js';
import { carryIns } from '../repos/carryIns.js';
import { categories } from '../repos/categories.js';
import { creditCards } from '../repos/creditCards.js';
import { dividendPayments } from '../repos/dividendPayments.js';
import { holdings } from '../repos/holdings.js';
import { identity } from '../repos/identity.js';
import { memberships } from '../repos/memberships.js';
import { moneyMoves } from '../repos/moneyMoves.js';
import { months } from '../repos/months.js';
import { optionTradeItem, optionTrades } from '../repos/optionTrades.js';
import { otherIncome } from '../repos/otherIncome.js';
import { paychecks } from '../repos/paychecks.js';
import { recurringBills } from '../repos/recurringBills.js';
import { setupProgress } from '../repos/setupProgress.js';
import { signUp } from '../repos/signUp.js';
import { splitSettingItem, splitSettings } from '../repos/splitSettings.js';
import { clearAll, seedHousehold, snapshotHousehold } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { SEED_HOUSEHOLD_ID, seedDev, type SeedOptions } from './seedDev.js';

let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
const NOW = new Date('2026-11-18T12:00:00Z');
const run = (options: Partial<SeedOptions> = {}) => seedDev(t.db, { now: NOW, ...options });

/**
 * For tests that only read the seeded data: one seed for the group. A seed is some 550 statements
 * one after another, which on DSQL takes 10 to 40 s (#154).
 */
const seededOnce = async () => {
  await clearAll(t.db);
  await run();
};
/** For tests that seed or change data themselves. */
const startEmpty = () => clearAll(t.db);

/** The seeded household as one of its members sees it. */
const ctx: HouseholdContext = {
  householdId: SEED_HOUSEHOLD_ID,
  userId: '00000000-0000-0000-0000-000000000000',
  role: 'owner',
};

async function november(): Promise<MonthCashflow> {
  const [pay, income, monthBills] = await Promise.all([
    paychecks.listForMonth(t.db, ctx, '2026-11'),
    otherIncome.listForMonth(t.db, ctx, '2026-11'),
    bills.listForMonth(t.db, ctx, '2026-11'),
  ]);
  return {
    paychecks: pay.map((p) => ({
      expectedCents: Number(p.expected_cents),
      receivedCents: p.received_cents === null ? null : Number(p.received_cents),
    })),
    otherIncome: income.map((i) => ({ amountCents: Number(i.amount_cents) })),
    bills: monthBills.map((b) => ({
      estimateCents: Number(b.estimate_cents),
      actualCents: b.actual_cents === null ? null : Number(b.actual_cents),
    })),
    cards: cardCashflow(await novemberCards()),
    checkingMovedCents: (await moneyMoves.list(t.db, ctx))
      .filter((m) => m.ym === '2026-11' && m.bucket === 'checking')
      .reduce((sum, m) => sum + Number(m.moved_cents), 0),
  };
}

async function novemberCards() {
  const [cards, statements] = await Promise.all([
    creditCards.list(t.db, ctx),
    cardStatements.listForMonths(t.db, ctx, ['2026-10', '2026-11']),
  ]);
  return cardMonthRows(
    cards.map((c) => ({
      id: c.id,
      nickname: c.nickname,
      dueDay: c.due_day,
      usualPlan: c.usual_plan,
      archived: c.archived_at !== null,
    })),
    statements.map((s) => ({
      cardId: s.card_id,
      ym: s.ym,
      statementCents: Number(s.statement_cents),
      minimumCents: Number(s.minimum_cents),
      plannedPaymentCents: Number(s.planned_payment_cents),
      paidCents: s.paid_cents === null ? null : Number(s.paid_cents),
      dueDate: s.due_date,
    })),
    '2026-11',
  );
}

const people = async () => (await memberships.list(t.db, ctx)).map((m) => [m.name, m.role]).sort();

describe('P2-11 the dev seed (spec §10)', () => {
  beforeAll(seededOnce);

  it('T2: seeded November reproduces $7,031.38 through the real repositories', async () => {
    const month = await november();

    expect(moneyIn({ ...month, checkingMovedCents: 0 })).toBe(703_138);
    // With what was moved to checking, and the cards and one-time bills (T8).
    expect(moneyIn(month)).toBe(738_943);
    expect(moneyOut(month)).toBe(563_957);
    expect(kept(month)).toBe(174_986);
  });

  it('creates "Our household" with John and a partner', async () => {
    const household = await t.db
      .selectFrom('households')
      .selectAll()
      .where('id', '=', SEED_HOUSEHOLD_ID)
      .executeTakeFirstOrThrow();
    expect(household).toMatchObject({
      name: 'Our household',
      mode: 'duo',
      timezone: 'America/New_York',
      first_month: '2026-11',
    });
    expect(await people()).toEqual([
      ['John', 'owner'],
      ['Sam', 'full'],
    ]);
    expect((await months.list(t.db, ctx)).map((m) => [m.ym, m.status])).toEqual([
      ['2026-11', 'open'],
    ]);
  });

  it('uses only made-up email addresses', async () => {
    const users = await t.db.selectFrom('users').select('email').execute();

    expect(users.every((u) => u.email.endsWith('@example.test'))).toBe(true);
  });

  it('adds the 12 recurring bills, $2,750 a month, each with a category', async () => {
    const rows = await recurringBills.list(t.db, ctx);
    const names = new Map((await categories.list(t.db, ctx)).map((c) => [c.id, c.name]));

    expect(
      rows
        .map((r) => [r.name, Number(r.estimate_cents), r.due_day, names.get(r.category_id)])
        .sort((a, b) => Number(a[1]) - Number(b[1]) || String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      ['CD contribution · 1', 2_000, 20, 'Savings'],
      ['CD contribution · 2', 2_000, 20, 'Savings'],
      ['Streaming', 3_600, 28, 'Subscriptions'],
      ['Lawn supplies', 4_500, 21, 'Home'],
      ['Water & sewer', 6_800, 18, 'Utilities'],
      ['Internet', 8_000, 10, 'Utilities'],
      ['Phone', 9_500, 14, 'Utilities'],
      ['HOA dues', 11_000, 25, 'Housing'],
      ['Pool service', 12_000, 6, 'Home'],
      ['Car insurance', 14_200, 12, 'Insurance'],
      ['Electric', 16_400, 5, 'Utilities'],
      ['Mortgage', 185_000, 1, 'Housing'],
    ]);
    const inMonth = await bills.listForMonth(t.db, ctx, '2026-11');
    expect(inMonth.filter((b) => b.kind === 'recurring')).toHaveLength(12);
  });

  it('puts the same 8 bills on autopay as design/Recurring.png', async () => {
    const rows = await recurringBills.list(t.db, ctx);

    expect(
      rows
        .filter((r) => r.autopay)
        .map((r) => r.name)
        .sort(),
    ).toEqual([
      'CD contribution · 1',
      'CD contribution · 2',
      'Car insurance',
      'Electric',
      'Internet',
      'Mortgage',
      'Phone',
      'Streaming',
    ]);
  });

  it('has the checking and savings balances of design/Accounts.png', async () => {
    const listed = await accounts.listWithBalance(t.db, ctx);

    expect(listed.map((a) => [a.name, a.balance_cents]).sort()).toEqual([
      ['Brokerage', 15_445],
      // Cash is not on the artboard: its balance is made up.
      ['Cash', 12_000],
      ['Everyday checking', 114_012],
      ['High-yield savings', 1_842_055],
    ]);
  });

  it('P4-03: right after seeding, nothing has moved since the balances were entered', async () => {
    const list = await bankBalances.read(t.db, ctx, '2026-11-18');

    expect(list.map((a) => a.sinceCents)).toEqual([0, 0, 0]);
  });

  it('marks Nov 6 received at $3,272.18 and leaves Nov 20 expected', async () => {
    const pay = await paychecks.listForMonth(t.db, ctx, '2026-11');

    expect(pay.map((p) => [p.expected_date, Number(p.expected_cents), p.received_date])).toEqual([
      ['2026-11-06', 322_500, '2026-11-06'],
      ['2026-11-20', 322_500, null],
    ]);
    expect(Number(pay[0]?.received_cents)).toBe(327_218);
  });

  it('adds three one-time income entries, $534.20', async () => {
    const income = await otherIncome.listForMonth(t.db, ctx, '2026-11');

    expect(income.map((i) => [i.date, i.type, Number(i.amount_cents)])).toEqual([
      ['2026-11-15', 'refund', 6_420],
      ['2026-11-12', 'sale', 12_000],
      ['2026-11-03', 'side_work', 35_000],
    ]);
    expect(income.every((i) => i.account_id !== null)).toBe(true);
  });

  it('sets up accounts and leaves setup finished', async () => {
    const listed = await accounts.list(t.db, ctx);
    expect(listed.map((a) => [a.name, a.type, a.is_primary_checking]).sort()).toEqual([
      ['Brokerage', 'brokerage', false],
      ['Cash', 'cash', false],
      ['Everyday checking', 'checking', true],
      ['High-yield savings', 'savings', false],
    ]);
    const steps = await setupProgress.list(t.db, ctx);
    expect(steps.map((s) => [s.step, s.status])).toEqual([
      [1, 'done'],
      [2, 'done'],
      [3, 'done'],
      [4, 'done'],
      [5, 'done'],
      [6, 'done'],
      [7, 'done'],
      [8, 'done'],
      [9, 'done'],
    ]);
  });
});

describe('P3-12 the dev seed, part 2: investments (spec §10)', () => {
  beforeAll(seededOnce);

  it('adds the 8 holdings and $154.45 of cash, as design/Accounts.png', async () => {
    const held = await holdings.list(t.db, ctx);

    expect(held.map((h) => [h.ticker, h.pay_frequency, Number(h.price_cents)])).toEqual([
      ['BTCI', 'monthly', 2_452],
      ['CONY', 'monthly', 780],
      ['EGGY', 'monthly', 2_095],
      ['JEPQ', 'monthly', 5_740],
      ['QDTE', 'weekly', 3_120],
      ['STRC', 'daily', 9_840],
      ['XDTE', 'weekly', 4_110],
      ['YMAX', 'weekly', 1_385],
    ]);
    const cash = await brokerage.get(t.db, ctx);
    const summary = brokerageSummary(
      held.map((h) => ({
        id: h.id,
        ticker: h.ticker,
        payFrequency: h.pay_frequency,
        sharesMicro: Number(h.shares_micro),
        priceCents: Number(h.price_cents),
        priceUpdatedOn: h.price_updated_on,
      })),
      cash.cashCents,
    );
    expect(summary).toMatchObject({
      holdingsCents: 6_617_124,
      cashCents: 15_445,
      totalCents: 6_632_569,
    });
  });

  it('logs the four option trades of design/Income.png, $960 of premium', async () => {
    const trades = (await optionTrades.list(t.db, ctx)).map(optionTradeItem);

    expect(trades.map((o) => [o.ticker, o.kind, o.openDate, o.premiumCents, o.status])).toEqual([
      ['SOFI', 'put', '2026-11-14', 18_400, 'open'],
      ['AMD', 'put', '2026-11-10', 24_600, 'open'],
      ['PLTR', 'call', '2026-11-06', 31_800, 'open'],
      ['SOFI', 'put', '2026-11-03', 21_200, 'expired'],
    ]);
  });

  it('logs weekly and daily dividends of $278.73 and monthly ones of $674.45, none after today', async () => {
    const paid = await dividendPayments.list(t.db, ctx);
    const total = (type: string) =>
      paid.filter((p) => p.income_type === type).reduce((s, p) => s + Number(p.amount_cents), 0);

    expect([total('weekly'), total('monthly')]).toEqual([27_873, 67_445]);
    expect(paid.every((p) => p.date >= '2026-11-01' && p.date <= '2026-11-18')).toBe(true);
  });

  it('applies the Balanced splits from January 2026', async () => {
    const settings = (await splitSettings.list(t.db, ctx)).map(splitSettingItem);

    expect(new Set(settings.map((s) => s.effectiveYm))).toEqual(new Set(['2026-01']));
    expect(splitSetFor(settings, '2026-11')).toEqual(SPLIT_PRESETS[0]?.splits);
  });

  it('carries $72.35 in from October, and has weeks 1 and 2 checked off', async () => {
    const carried = await carryIns.list(t.db, ctx, '2026-11');
    const moves = await moneyMoves.list(t.db, ctx);

    expect(carried.map((c) => [c.bucket, Number(c.amount_cents)])).toEqual([
      ['checking', 1_240],
      ['reinvest_monthly', 4_120],
      ['reinvest_quarterly', 0], // F-04: the fifth bucket, with nothing in it
      ['reinvest_weekly', 1_875],
      ['savings', 0],
    ]);
    // F-04: weeks 1 and 2 check off all five buckets, reinvest quarterly at $0.
    expect(moves.map((m) => m.week)).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 2]);
  });

  it('adds the four cards of design/Bills.png, the Gas card not yet entered', async () => {
    const rows = await novemberCards();

    expect(
      rows
        .map((r) => [r.nickname, r.statement?.plannedPaymentCents ?? null, r.previousCents])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      ['Cash-back card', 128_417, 110_255],
      ['Gas card', null, 9_820],
      ['Store card', 20_000, 21_200],
      ['Travel card', 96_840, 104_010],
    ]);
    // Nothing carried into November: October’s statements were paid in full.
    expect(rows.every((r) => r.carriedCents === 0)).toBe(true);
  });

  it('adds $437 of one-time bills and marks 8 of the month’s bills paid', async () => {
    const inMonth = await bills.listForMonth(t.db, ctx, '2026-11');
    const oneTime = inMonth.filter((b) => b.kind === 'one_time');

    expect(oneTime.reduce((sum, b) => sum + Number(b.estimate_cents), 0)).toBe(43_700);
    expect(inMonth.filter((b) => b.paid_at !== null)).toHaveLength(8);
  });
});

describe('P2-11 running it again', () => {
  beforeEach(startEmpty);

  it('refuses, and changes nothing', async () => {
    await run();
    const rows = (await recurringBills.list(t.db, ctx)).map((r) => r.id).sort();

    await expect(run()).rejects.toThrow(/--reset/);

    expect((await recurringBills.list(t.db, ctx)).map((r) => r.id).sort()).toEqual(rows);
  });

  it('--reset rebuilds the seeded household from nothing', async () => {
    await run();
    await creditCards.create(t.db, ctx, { nickname: 'Extra', dueDay: 1, usualPlan: 'full' });

    await run({ reset: true });

    expect((await creditCards.list(t.db, ctx)).map((c) => c.nickname)).not.toContain('Extra');
    expect(await creditCards.list(t.db, ctx)).toHaveLength(4);
    expect(await holdings.list(t.db, ctx)).toHaveLength(8);
    expect(await moneyMoves.list(t.db, ctx)).toHaveLength(10); // F-04: five buckets a week
    expect(await recurringBills.list(t.db, ctx)).toHaveLength(12);
    expect(await people()).toHaveLength(2);
    expect(moneyIn(await november())).toBe(738_943);
  });

  it('a rebuild that fails part way leaves the seeded household as it was', async () => {
    await run();
    const before = await people();
    const ids = (await recurringBills.list(t.db, ctx)).map((r) => r.id).sort();
    /** The same database, failing when the members are written back. */
    const failing = t.db.withPlugin({
      transformQuery: ({ node }) => {
        if (node.kind === 'InsertQueryNode' && node.into?.table.identifier.name === 'memberships') {
          throw new Error('connection lost');
        }
        return node;
      },
      transformResult: ({ result }) => Promise.resolve(result),
    });

    await expect(seedDev(failing, { now: NOW, reset: true })).rejects.toThrow('connection lost');

    expect(await people()).toEqual(before);
    expect((await recurringBills.list(t.db, ctx)).map((r) => r.id).sort()).toEqual(ids);
  });

  it('never touches another household', async () => {
    const other = await seedHousehold(t.db, 'B');
    const before = await snapshotHousehold(t.db, other);

    await run();
    await run({ reset: true });

    expect(await snapshotHousehold(t.db, other)).toEqual(before);
  });
});

describe('P2-11 signing in to the seeded household', () => {
  beforeEach(startEmpty);

  const OWNER = 'owner@dev.example.test';
  const signedUp = () =>
    signUp.createHousehold(t.db, {
      mode: 'solo',
      householdName: 'Trying it out',
      userName: 'Jo',
      email: OWNER,
      cognitoSub: 'sub-real',
      timezone: 'America/New_York',
      firstMonth: '2026-11',
    });
  const membership = async () => (await identity.findByCognitoSub(t.db, 'sub-real'))?.membership;

  it('refuses an email with no dev login, before changing anything', async () => {
    await run();

    await expect(run({ reset: true, ownerEmail: 'nobody@example.test' })).rejects.toThrow(
      /sign up/i,
    );

    expect(await people()).toHaveLength(2);
  });

  it('asks before moving a login out of its own household', async () => {
    await signedUp();

    await expect(run({ ownerEmail: OWNER })).rejects.toThrow(/--leave-household/);

    expect((await membership())?.householdName).toBe('Trying it out');
    expect(await people()).toEqual([]);
  });

  it('makes that login the owner, in place of the made-up John', async () => {
    const own = await signedUp();

    await run({ ownerEmail: ' Owner@Dev.Example.Test ', leaveHousehold: true });

    expect(await membership()).toMatchObject({ householdId: SEED_HOUSEHOLD_ID, role: 'owner' });
    expect(await people()).toEqual([
      ['Jo', 'owner'],
      ['Sam', 'full'],
    ]);
    // Their old household stays, without them.
    const old = await t.db
      .selectFrom('households')
      .select('id')
      .where('id', '=', own.householdId)
      .execute();
    expect(old).toHaveLength(1);
  });

  it('--reset keeps the real logins that are in the household', async () => {
    await signedUp();
    await run({ ownerEmail: OWNER, leaveHousehold: true });

    await run({ reset: true });

    expect(await membership()).toMatchObject({ householdId: SEED_HOUSEHOLD_ID, role: 'owner' });
    expect(await people()).toEqual([
      ['Jo', 'owner'],
      ['Sam', 'full'],
    ]);
  });

  const login = (name: string, email = `${name}@dev.example.test`) =>
    signUp.createHousehold(t.db, {
      mode: 'solo',
      householdName: `${name}'s`,
      userName: name,
      email,
      cognitoSub: `sub-${name}`,
      timezone: 'America/New_York',
      firstMonth: '2026-11',
    });

  it('will not make a third member', async () => {
    await signedUp();
    await run({ ownerEmail: OWNER, leaveHousehold: true });
    await login('kit');
    await run({ reset: true, ownerEmail: 'kit@dev.example.test', leaveHousehold: true });
    const third = await login('lee');

    await expect(
      run({ reset: true, ownerEmail: 'lee@dev.example.test', leaveHousehold: true }),
    ).rejects.toThrow(/two members/);

    expect(await people()).toEqual([
      ['Jo', 'full'],
      ['kit', 'owner'],
    ]);
    const still = await identity.findByCognitoSub(t.db, 'sub-lee');
    expect(still?.membership?.householdId).toBe(third.householdId);
  });

  it.each(['john@example.test', 'partner@example.test'])(
    'will not take the made-up %s as a login',
    async (email) => {
      await run();

      await expect(run({ reset: true, ownerEmail: email })).rejects.toThrow(/made-up/);

      expect(await people()).toHaveLength(2);
    },
  );

  it('will not leave another household without its owner', async () => {
    const own = await signedUp();
    const partner = await login('pat');
    // Pat joins Jo's household as its second member.
    await t.db.deleteFrom('memberships').where('user_id', '=', partner.userId).execute();
    await t.db
      .insertInto('memberships')
      .values({ household_id: own.householdId, user_id: partner.userId, role: 'full' })
      .execute();

    await expect(run({ ownerEmail: OWNER, leaveHousehold: true })).rejects.toThrow(/other member/);

    expect((await membership())?.householdId).toBe(own.householdId);
    expect(await people()).toEqual([]);
  });

  it('lets a partner leave their household', async () => {
    const own = await signedUp();
    await login('pat');
    const pat = await identity.findByCognitoSub(t.db, 'sub-pat');
    await t.db
      .deleteFrom('memberships')
      .where('user_id', '=', pat?.user.id ?? '')
      .execute();
    await t.db
      .insertInto('memberships')
      .values({ household_id: own.householdId, user_id: pat?.user.id ?? '', role: 'full' })
      .execute();

    await run({ ownerEmail: 'pat@dev.example.test', leaveHousehold: true });

    expect((await membership())?.householdId).toBe(own.householdId);
    expect(await people()).toEqual([
      ['Sam', 'full'],
      ['pat', 'owner'],
    ]);
  });

  it('a second login can take over, and the first keeps full access', async () => {
    await signedUp();
    await run({ ownerEmail: OWNER, leaveHousehold: true });
    await signUp.createHousehold(t.db, {
      mode: 'solo',
      householdName: 'Second',
      userName: 'Kit',
      email: 'kit@dev.example.test',
      cognitoSub: 'sub-kit',
      timezone: 'America/New_York',
      firstMonth: '2026-11',
    });

    await run({ reset: true, ownerEmail: 'kit@dev.example.test', leaveHousehold: true });

    // Two real people fill the household, so the made-up partner leaves.
    expect(await people()).toEqual([
      ['Jo', 'full'],
      ['Kit', 'owner'],
    ]);
  });
});
