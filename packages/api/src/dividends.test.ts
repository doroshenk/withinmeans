import { createTestDb, type TestDb } from '@withinmeans/db/testing';
import { dividendWeekGrid } from '@withinmeans/domain';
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

let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  for (const table of [
    'dividend_payments',
    'option_trades',
    'share_trades',
    'holdings',
    'balance_snapshots',
    'accounts',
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

const strc = {
  ticker: 'strc',
  payFrequency: 'daily' as const,
  sharesMicro: 160_000_000,
  priceCents: 9_840,
};
const jepq = { ...strc, ticker: 'JEPQ', payFrequency: 'monthly' as const };
const week = {
  ticker: 'STRC',
  weekOf: '2026-11-16',
  amounts: [410, 416, 409, null, null],
};

describe('P3-03 dividends API', () => {
  it('starts empty, with today’s date', async () => {
    const owner = await caller('sub-owner');

    expect(await owner.dividendPayments()).toEqual({ today: '2026-11-18', payments: [] });
  });

  it('logs a single payment, counted by how its holding pays', async () => {
    const owner = await caller('sub-owner');
    await owner.addHolding(jepq);

    const { id } = await owner.logDividend({
      ticker: 'jepq',
      date: '2026-11-18',
      amountCents: 5_000,
    });

    expect((await owner.dividendPayments()).payments).toEqual([
      { id, ticker: 'JEPQ', date: '2026-11-18', amountCents: 5_000, incomeType: 'monthly' },
    ]);
  });

  it('A daily payer’s payments count as weekly income', async () => {
    const owner = await caller('sub-owner');
    await owner.addHolding(strc);

    await owner.saveDividendWeek(week);

    const { payments } = await owner.dividendPayments();
    expect(payments).toHaveLength(3);
    expect(payments.every((p) => p.incomeType === 'weekly')).toBe(true);
  });

  it('Saving a week grid replaces only that ticker’s payments in that week', async () => {
    const owner = await caller('sub-owner');
    await owner.addHolding(strc);
    await owner.addHolding(jepq);
    await owner.logDividend({ ticker: 'STRC', date: '2026-11-13', amountCents: 412 });
    await owner.logDividend({ ticker: 'JEPQ', date: '2026-11-17', amountCents: 5_000 });
    await owner.saveDividendWeek(week);

    await owner.saveDividendWeek({ ...week, amounts: [411, null, 409, null, null] });

    const { payments } = await owner.dividendPayments();
    expect(dividendWeekGrid(payments, 'STRC', '2026-11-16').map((d) => d.amountCents)).toEqual([
      411,
      null,
      409,
      null,
      null,
    ]);
    expect(payments.map((p) => [p.ticker, p.date, p.amountCents])).toEqual([
      ['STRC', '2026-11-18', 409],
      ['JEPQ', '2026-11-17', 5_000],
      ['STRC', '2026-11-16', 411],
      ['STRC', '2026-11-13', 412],
    ]);
  });

  it('refuses a ticker that is not held, and a day that has not come', async () => {
    const owner = await caller('sub-owner');

    await expect(
      owner.logDividend({ ticker: 'STRC', date: '2026-11-18', amountCents: 1 }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await owner.addHolding(strc);
    await expect(
      owner.saveDividendWeek({ ...week, amounts: [null, null, null, 400, null] }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('removes a payment, and keeps one household’s payments from another', async () => {
    const owner = await caller('sub-owner');
    const other = await caller('sub-other');
    await owner.addHolding(jepq);
    const { id } = await owner.logDividend({ ticker: 'JEPQ', date: '2026-11-18', amountCents: 1 });

    expect((await other.dividendPayments()).payments).toEqual([]);
    await expect(other.removeDividend({ id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await (await caller('sub-view')).dividendPayments()).payments).toHaveLength(1);

    await owner.removeDividend({ id });
    expect((await owner.dividendPayments()).payments).toEqual([]);
  });
});
