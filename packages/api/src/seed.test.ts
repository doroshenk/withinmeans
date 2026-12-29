import { SEED_HOUSEHOLD_ID, seedDev } from '@withinmeans/db/seed';
import { createTestDb, type TestDb } from '@withinmeans/db/testing';
import {
  billsCovered,
  billsMonthSummary,
  cardCashflow,
  checkingForecast,
  dueSoon,
  forecastVerdict,
  laterText,
  incomeMonth,
  kept,
  moneyIn,
  moneyOut,
  moveSuggestion,
  moveWeekCards,
  movesCard,
  plannedCheckingCents,
  spentPct,
  status,
  type Bucket,
  type MonthCashflow,
  type Week,
} from '@withinmeans/domain';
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

const YM = '2026-11';

let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  await seedDev(t.db, { now: new Date('2026-11-18T12:00:00Z'), reset: true });
});

/** The API as the seeded household's made-up owner calls it, today being Wed Nov 18, 2026. */
async function seededOwner() {
  const { logger } = captureLogger();
  const ctx = await createContextFactory({
    db: t.db,
    verifier: fakeVerifier,
    logger,
    identityProvider: fakeIdentityProvider(),
    clock: testClock,
    invites: fakeInviteDeps(),
  })('Bearer good:seed:john');
  expect(ctx.household?.householdId).toBe(SEED_HOUSEHOLD_ID);
  return appRouter.createCaller(ctx);
}

async function incomePage() {
  return (await seededOwner()).incomePage({ ym: YM });
}

async function week(n: Week) {
  const card = moveWeekCards(await incomePage()).find((c) => c.week === n);
  if (card === undefined) throw new Error(`No card for week ${n}`);
  return card;
}

async function suggestion(bucket: Bucket) {
  const data = await incomePage();
  const available = moveWeekCards(data)[2]?.moves.buckets[bucket].availableCents ?? 0;
  return moveSuggestion(bucket, available, data.holdings).text;
}

async function billsPage() {
  const page = await (await seededOwner()).billsPage({ ym: YM });
  const cashflow: MonthCashflow = {
    paychecks: page.paychecks,
    otherIncome: page.otherIncome,
    bills: page.bills,
    cards: cardCashflow(page.cards),
    checkingMovedCents: page.checkingMovedCents,
  };
  return { page, cashflow };
}

describe('P3-12 seeded data reproduces T4–T10 through the real API (spec §10)', () => {
  it('shows November’s investment income, $1,913.18, and October’s carry-in, $72.35', async () => {
    const data = await incomePage();
    const { income, moves } = incomeMonth(data);

    expect(income.totals).toEqual({
      options: 96_000,
      weekly: 27_873,
      monthly: 67_445,
      quarterly: 0,
    }); // F-04
    expect(income.totalCents).toBe(191_318);
    expect(data.carryIn).toEqual({
      savings: 0,
      checking: 1_240,
      reinvest_weekly: 1_875,
      reinvest_monthly: 4_120,
      reinvest_quarterly: 0, // F-04
    });
    expect(moves?.carryInCents).toBe(7_235);
  });

  it('T4: week 3 available is savings $71.76, checking $50.93, reinvest weekly $14.20, reinvest monthly $140.25 (total $277.14)', async () => {
    const third = await week(3);
    const { buckets, totals } = third.moves;

    expect([
      buckets.savings.availableCents,
      buckets.checking.availableCents,
      buckets.reinvest_weekly.availableCents,
      buckets.reinvest_monthly.availableCents,
    ]).toEqual([7_176, 5_093, 1_420, 14_025]);
    expect(totals.availableCents).toBe(27_714);
    expect(movesCard(await incomePage())).toMatchObject({ doneCount: 0, readyCents: 27_714 });
  });

  it('T5: the reinvest weekly suggestion for $14.20 is "Buy 1 YMAX = $13.85 · $0.35 stays"', async () => {
    expect(await suggestion('reinvest_weekly')).toBe('Buy 1 YMAX = $13.85 · $0.35 stays');
  });

  it('T6: the reinvest monthly suggestion for $140.25 buys 4 of 4 tickers, 7 shares', async () => {
    expect(await suggestion('reinvest_monthly')).toBe(
      'Buy 1 JEPQ, 1 BTCI, 1 EGGY, 4 CONY = $134.07 · $6.18 stays (4 of 4 tickers · 7 shares)',
    );
  });

  it('T7: week 3 reinvest weekly moved $13.85 instead of $14.20 carries $0.35 into week 4', async () => {
    await (
      await seededOwner()
    ).checkOffMove({ ym: YM, week: 3, bucket: 'reinvest_weekly', movedCents: 1_385 });

    expect((await week(3)).moves.buckets.reinvest_weekly.carryOutCents).toBe(35);
    expect((await week(4)).moves.buckets.reinvest_weekly.carryInCents).toBe(35);
  });

  it('T8: checking moved $358.05 → money in $7,389.43, out $5,639.57, kept $1,749.86, 76%, within means', async () => {
    const { page, cashflow } = await billsPage();

    expect(page.checkingMovedCents).toBe(35_805);
    expect(moneyIn(cashflow)).toBe(738_943);
    expect(moneyOut(cashflow)).toBe(563_957);
    expect(kept(cashflow)).toBe(174_986);
    expect(spentPct(cashflow)).toBe(76);
    expect(status(cashflow)).toBe('within');
  });

  it('shows the Bills tiles of design/Bills.png: $3,187 bills, $2,452.57 cards, $2,828 paid', async () => {
    const { page } = await billsPage();

    expect(billsMonthSummary({ ...page, cards: cardCashflow(page.cards) })).toMatchObject({
      billsCents: 318_700,
      cardsCents: 245_257,
      paidCents: 282_800,
    });
  });

  it('T9: $358.05 covers 6 of 12 bills, Phone partial at $89.05 of $95, 13% of $2,750', async () => {
    const { page } = await billsPage();

    const covered = billsCovered(page.bills, page.checkingMovedCents);

    expect(covered).toMatchObject({ fullCount: 6, count: 12, totalCents: 275_000, pct: 13 });
    expect(covered.rows.slice(0, 6).reduce((sum, row) => sum + row.amountCents, 0)).toBe(26_900);
    expect(covered.rows[6]).toEqual({
      name: 'Phone',
      amountCents: 9_500,
      coveredCents: 8_905,
      state: 'partial',
    });
  });

  it('T10: November’s planned checking share is $396.57', async () => {
    const { income, splits } = incomeMonth(await incomePage());

    expect(plannedCheckingCents(income, splits)).toBe(39_657);
  });
});

describe('P4-04 the seeded checking forecast (spec §5.8)', () => {
  it('is lowest today at $1,072.12, $72.12 above the cushion, and warns about Dec 1', async () => {
    const data = await (await seededOwner()).forecastPage();
    const forecast = checkingForecast(data);
    if (forecast === null) throw new Error('No forecast');

    // The Store card's $200 on Nov 30 falls after November's last week, as the design has it.
    expect(forecastVerdict(forecast, data).text).toBe(
      'Lowest $1,072.12 today · $72.12 above your $1,000 cushion. Ends the month at $1,804.48.',
    );
    expect(forecast.later && laterText(forecast.later)).toBe(
      'Below your cushion on Tue, Dec 1: −$245.52',
    );
  });
});

describe('P4-05 the seeded This week (spec §5.13)', () => {
  it('has the Nov 20 paycheck, the bills due Nov 18–25 and the missing Gas statement', async () => {
    const owner = await seededOwner();
    const [week, forecast] = await Promise.all([owner.weekPage(), owner.forecastPage()]);

    const items = dueSoon({ ...week, forecast }, week.today);

    const of = (kind: string) => items.filter((i) => i.kind === kind);
    expect(of('paycheck').map((i) => [i.title, i.date])).toEqual([
      ['Paycheck · Main job', '2026-11-20'],
    ]);
    expect(of('bill').map((i) => [i.title, i.date])).toEqual([
      ['Water & sewer', '2026-11-18'],
      ['CD contribution · 1', '2026-11-20'],
      ['CD contribution · 2', '2026-11-20'],
      ['Lawn supplies', '2026-11-21'],
      ['Tire rotation', '2026-11-24'],
      ['HOA dues', '2026-11-25'],
    ]);
    expect(of('card').map((i) => i.title)).toEqual(['Cash-back card payment']);
    expect(of('statement').map((i) => i.title)).toEqual(['Gas card statement']);
    expect(of('moves')).toMatchObject([{ title: 'Week 3 money moves', amountCents: 27_714 }]);
    expect(of('cushion')).toMatchObject([{ date: '2026-12-01' }]);
    expect(of('balances')).toEqual([]);
  });
});
