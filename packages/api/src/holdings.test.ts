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

let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  for (const table of [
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

const cony = {
  ticker: 'cony',
  payFrequency: 'monthly' as const,
  sharesMicro: 260_000_000,
  priceCents: 780,
};

describe('P3-01 holdings API', () => {
  it('starts empty, with today’s date and no cash', async () => {
    const owner = await caller('sub-owner');

    expect(await owner.holdingsPage()).toEqual({ today: '2026-11-18', holdings: [], cashCents: 0 });
  });

  it('adds a holding in upper case, dated today, and shows it', async () => {
    const owner = await caller('sub-owner');

    const { id } = await owner.addHolding(cony);

    expect((await owner.holdingsPage()).holdings).toEqual([
      {
        id,
        ticker: 'CONY',
        payFrequency: 'monthly',
        sharesMicro: 260_000_000,
        priceCents: 780,
        priceUpdatedOn: '2026-11-18',
      },
    ]);
  });

  it('changes the shares and the price of a holding, and removes it', async () => {
    const owner = await caller('sub-owner');
    const { id } = await owner.addHolding(cony);

    await owner.updateHolding({ id, sharesMicro: 264_000_000 });
    await owner.updateHolding({ id, priceCents: 800 });
    expect((await owner.holdingsPage()).holdings[0]).toMatchObject({
      sharesMicro: 264_000_000,
      priceCents: 800,
    });

    await owner.removeHolding({ id });
    expect((await owner.holdingsPage()).holdings).toEqual([]);
  });

  it('A buy changes shares and cash: 260 → 264 shares, $154.45 → $123.25', async () => {
    const owner = await caller('sub-owner');
    await owner.addHolding(cony);
    await owner.saveBrokerageCash({ cashCents: 15_445 });

    await owner.recordShareTrade({
      ticker: 'CONY',
      side: 'buy',
      date: '2026-11-18',
      sharesMicro: 4_000_000,
      priceCents: 780,
    });

    const page = await owner.holdingsPage();
    expect(page.holdings[0]?.sharesMicro).toBe(264_000_000);
    expect(page.cashCents).toBe(12_325);
  });

  it('Also use this as the ticker’s current price', async () => {
    const owner = await caller('sub-owner');
    await owner.addHolding(cony);

    await owner.recordShareTrade({
      ticker: 'CONY',
      side: 'buy',
      date: '2026-11-18',
      sharesMicro: 1_000_000,
      priceCents: 900,
      updatePrice: true,
    });

    expect((await owner.holdingsPage()).holdings[0]).toMatchObject({ priceCents: 900 });
  });

  it('the cash entered is as of today', async () => {
    const owner = await caller('sub-owner');

    await owner.saveBrokerageCash({ cashCents: 15_445 });
    await owner.addHolding(cony);
    await owner.recordShareTrade({
      ticker: 'CONY',
      side: 'buy',
      date: '2026-11-18',
      sharesMicro: 1_000_000,
      priceCents: 780,
    });

    // A trade dated today is after nothing: the cash was entered as of today, so it counts it.
    expect((await owner.holdingsPage()).cashCents).toBe(15_445);
  });

  it.each([
    ['a ticker that is already held', 'CONFLICT'],
    ['a bad ticker', 'BAD_REQUEST'],
  ])('rejects %s', async (name, code) => {
    const owner = await caller('sub-owner');
    await owner.addHolding(cony);

    const again = name.includes('held') ? cony : { ...cony, ticker: 'AB1' };

    await expect(owner.addHolding(again)).rejects.toMatchObject({ code });
  });

  it('cannot sell more than is owned, and says so', async () => {
    const owner = await caller('sub-owner');
    await owner.addHolding(cony);

    await expect(
      owner.recordShareTrade({
        ticker: 'CONY',
        side: 'sell',
        date: '2026-11-18',
        sharesMicro: 260_000_001,
        priceCents: 780,
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST', message: 'You only own 260 shares of CONY.' });
    expect((await owner.holdingsPage()).holdings[0]?.sharesMicro).toBe(260_000_000);
  });

  it('keeps another household out', async () => {
    const owner = await caller('sub-owner');
    const { id } = await owner.addHolding(cony);
    const other = await caller('sub-other');

    expect((await other.holdingsPage()).holdings).toEqual([]);
    await expect(other.updateHolding({ id, priceCents: 1 })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(other.removeHolding({ id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      other.recordShareTrade({
        ticker: 'CONY',
        side: 'buy',
        date: '2026-11-18',
        sharesMicro: 1,
        priceCents: 1,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await owner.holdingsPage()).holdings).toHaveLength(1);
  });

  it('T21: shows a view-only member the holdings, and changes nothing for them', async () => {
    const owner = await caller('sub-owner');
    const { id } = await owner.addHolding(cony);
    const view = await caller('sub-view');

    expect((await view.holdingsPage()).holdings).toHaveLength(1);
    await expect(view.updateHolding({ id, priceCents: 1 })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('does not log amounts or tickers’ values', async () => {
    const logged: string[] = [];
    const ctx = await createContextFactory({
      db: t.db,
      verifier: fakeVerifier,
      logger: { info: (m, f) => logged.push(JSON.stringify({ m, f })), error: () => {} },
      identityProvider: fakeIdentityProvider(),
      clock: testClock,
      invites: fakeInviteDeps(),
    })('Bearer good:sub-owner');
    const owner = appRouter.createCaller(ctx);

    await owner.addHolding(cony);

    expect(logged.join('')).not.toMatch(/Cents|780/);
  });
});

describe('P3-01 the brokerage account is not a bank account (setup step 2)', () => {
  it('is not listed among the bank accounts, though it holds cash', async () => {
    const owner = await caller('sub-owner');
    await owner.addAccount({ name: 'Everyday checking', type: 'checking', balanceCents: 114_012 });

    await owner.saveBrokerageCash({ cashCents: 15_445 });

    const { accounts } = await owner.setupAccounts();
    expect(accounts.map((a) => a.name)).toEqual(['Everyday checking']);
  });

  it('does not count as the bank account that step 2 needs', async () => {
    const owner = await caller('sub-owner');
    await owner.saveBrokerageCash({ cashCents: 15_445 });

    await expect(owner.saveSetupStep({ step: 2, status: 'done' })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: 'Add at least one account.',
    });

    await owner.addAccount({ name: 'Everyday checking', type: 'checking', balanceCents: 1 });
    await expect(owner.saveSetupStep({ step: 2, status: 'done' })).resolves.toBeTruthy();
  });
});
