import { sql, type KyselyPlugin, type RootOperationNode } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Conflict, Forbidden, InvalidInput, type HouseholdContext } from '../context.js';
import { clearAll } from '../testing/fixtures.js';
import { createTestDb, type TestDb } from '../testing/harness.js';
import { accounts } from './accounts.js';
import { bankBalances } from './bankBalances.js';
import { bills } from './bills.js';
import { categories } from './categories.js';
import { creditCards } from './creditCards.js';
import { cardStatements } from './cardStatements.js';
import { otherIncome } from './otherIncome.js';
import { paychecks } from './paychecks.js';
import { paySchedules } from './paySchedules.js';
import { openMonth } from './openMonth.js';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const TODAY = '2026-11-18';
const ENTERED = '2026-11-15T12:00:00Z';
/** Later than any time this test run can save at, so a payment is after any balance. */
const LATER = new Date('2100-01-01T00:00:00Z');

const ctx: HouseholdContext = {
  householdId: HOUSEHOLD,
  userId: '33333333-3333-4333-8333-333333333333',
  role: 'owner',
};

let t: TestDb;
let checking: string;
let savings: string;
let categoryId: string;

/** The value, which the test's own setup guarantees is there. */
function found<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value');
  return value;
}

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});
beforeEach(async () => {
  await clearAll(t.db);
  await t.db
    .insertInto('households')
    .values({
      id: HOUSEHOLD,
      name: 'One',
      mode: 'solo',
      timezone: 'America/New_York',
      first_month: '2026-11',
    })
    .execute();
  await categories.seedDefaults(t.db, ctx, ['Home']);
  categoryId = found((await categories.list(t.db, ctx))[0]).id;
  const add = async (name: string, type: 'checking' | 'savings', balanceCents: number) =>
    (await accounts.createWithBalance(t.db, ctx, { name, type, balanceCents, date: '2026-11-15' }))
      .id;
  checking = await add('Everyday checking', 'checking', 124_692);
  savings = await add('Savings', 'savings', 100_000);
  await t.db
    .updateTable('balance_snapshots')
    .set({ created_at: new Date(ENTERED) })
    .execute();
});

const account = async (id: string) =>
  found((await bankBalances.read(t.db, ctx, TODAY)).find((a) => a.id === id));

const payBill = (amountCents: number) =>
  bills.create(
    t.db,
    ctx,
    { name: 'Water', amountCents, dueDate: TODAY, categoryId, paid: true },
    LATER,
  );

const counts = async () => ({
  bills: (await t.db.selectFrom('bills').select('id').execute()).length,
  income: (await t.db.selectFrom('other_income').select('id').execute()).length,
  snapshots: (await t.db.selectFrom('balance_snapshots').select('id').execute()).length,
});

describe('P4-03 reading the balances with what was recorded since (spec §5.8)', () => {
  it('Expected balance = last snapshot + recorded flows since', async () => {
    await payBill(11_000);
    const card = await creditCards.create(t.db, ctx, {
      nickname: 'Travel',
      dueDay: 26,
      usualPlan: 'full',
    });
    await cardStatements.save(
      t.db,
      ctx,
      {
        cardId: card.id,
        ym: '2026-11',
        statementCents: 3_200,
        minimumCents: 100,
        plannedPaymentCents: 3_200,
      },
      LATER,
    );
    await cardStatements.markPaid(t.db, ctx, card.id, '2026-11', 3_200, LATER);
    await otherIncome.create(t.db, ctx, {
      date: '2026-11-17',
      source: 'Sale',
      type: 'sale',
      amountCents: 5_000,
      accountId: checking,
    });
    await t.db
      .insertInto('money_moves')
      .values({
        household_id: HOUSEHOLD,
        ym: '2026-11',
        week: 3,
        bucket: 'savings',
        moved_cents: 700,
        done_at: LATER,
      })
      .execute();

    expect(await account(checking)).toMatchObject({
      name: 'Everyday checking',
      type: 'checking',
      isPrimaryChecking: true,
      balanceCents: 124_692,
      balanceDate: '2026-11-15',
      sinceCents: -9_200,
    });
    expect((await account(savings)).sinceCents).toBe(700);
  });

  it('a paycheck marked received on the balance’s own day counts when marked after it', async () => {
    await paySchedules.create(t.db, ctx, {
      name: 'Job',
      frequency: 'biweekly',
      anchorDate: '2026-11-06',
      usualCents: 50_000,
      accountId: checking,
    });
    await openMonth(t.db, ctx, '2026-11', new Date());
    const [first] = await paychecks.listForMonth(t.db, ctx, '2026-11');
    const mark = () =>
      paychecks.markReceived(t.db, ctx, found(first).id, {
        receivedCents: 50_000,
        receivedDate: '2026-11-15',
      });

    await mark();
    expect((await account(checking)).sinceCents).toBe(50_000);

    // Correcting it does not move when it was first marked.
    await sql`UPDATE paychecks SET received_at = '2026-11-15T09:00:00Z'`.execute(t.db);
    await mark();
    expect((await account(checking)).sinceCents).toBe(0);

    await paychecks.unmarkReceived(t.db, ctx, found(first).id, TODAY);
    const row = await sql<{
      received_at: Date | null;
    }>`SELECT received_at FROM paychecks WHERE id = ${found(first).id}`.execute(t.db);
    expect(row.rows[0]?.received_at).toBeNull();
  });

  it('says nothing about "since" for an account with no balance', async () => {
    const bare = await accounts.create(t.db, ctx, { name: 'New', type: 'cash' });

    expect(await account(bare.id)).toMatchObject({ balanceCents: null, sinceCents: null });
  });
});

describe('P4-03 saving a balance and logging the gap', () => {
  const entered = { date: TODAY, today: TODAY, balanceCents: 123_212 };

  it('logs missing money as a paid one-time bill, which the next comparison leaves out', async () => {
    await bankBalances.update(t.db, ctx, {
      ...entered,
      accountId: checking,
      log: { gapCents: -1_480, categoryId },
    });

    const [bill] = await bills.listForMonth(t.db, ctx, '2026-11');
    expect(bill).toMatchObject({
      name: 'Balance difference · Everyday checking',
      kind: 'one_time',
      due_date: TODAY,
      actual_cents: 1_480,
      category_id: categoryId,
    });
    expect(bill?.paid_at).not.toBeNull();
    expect(await account(checking)).toMatchObject({ balanceCents: 123_212, sinceCents: 0 });
  });

  it('logs extra money as one-time income into that account', async () => {
    await bankBalances.update(t.db, ctx, {
      ...entered,
      accountId: savings,
      balanceCents: 100_250,
      log: { gapCents: 250 },
    });

    const [income] = await otherIncome.listForMonth(t.db, ctx, '2026-11');
    expect(income).toMatchObject({
      source: 'Balance difference · Savings',
      type: 'other',
      amount_cents: 250,
      account_id: savings,
    });
    expect(await account(savings)).toMatchObject({ balanceCents: 100_250, sinceCents: 0 });
  });

  it('just saves the balance when nothing is to be logged', async () => {
    await bankBalances.update(t.db, ctx, { ...entered, accountId: checking });

    expect(await counts()).toEqual({ bills: 0, income: 0, snapshots: 3 });
  });

  it('changes nothing when the gap is no longer the one the user saw', async () => {
    await payBill(100);
    const before = await counts();

    await expect(
      bankBalances.update(t.db, ctx, {
        ...entered,
        accountId: checking,
        log: { gapCents: -1_480, categoryId },
      }),
    ).rejects.toThrow(Conflict);
    expect(await counts()).toEqual(before);
  });

  it.each([
    ['missing money outside primary checking', () => savings, { balanceCents: 99_000 }, -1_000],
    ['a missing amount with no category', () => checking, {}, -1_480],
    ['a gap on an earlier day', () => checking, { date: '2026-11-17' }, -1_480],
  ])('refuses %s, and changes nothing', async (_what, id, change, gapCents) => {
    const before = await counts();

    await expect(
      bankBalances.update(t.db, ctx, {
        ...entered,
        ...change,
        accountId: id(),
        log: { gapCents, ...(_what.includes('category') ? {} : { categoryId }) },
      }),
    ).rejects.toThrow(InvalidInput);
    expect(await counts()).toEqual(before);
  });

  it('logs nothing into a closed month', async () => {
    await t.db
      .insertInto('months')
      .values({
        household_id: HOUSEHOLD,
        ym: '2026-11',
        status: 'closed',
        started_at: new Date(ENTERED),
      })
      .execute();
    const before = await counts();

    await expect(
      bankBalances.update(t.db, ctx, {
        ...entered,
        accountId: checking,
        log: { gapCents: -1_480, categoryId },
      }),
    ).rejects.toThrow('That month is closed');
    expect(await counts()).toEqual(before);
  });

  it('T21: a view-only member cannot save', async () => {
    await expect(
      bankBalances.update(t.db, { ...ctx, role: 'view' }, { ...entered, accountId: checking }),
    ).rejects.toThrow(Forbidden);
  });
});

describe('P4-03 a database without paychecks.received_at yet', () => {
  // A deploy runs the new code before the migration that adds the column. Naming it then fails,
  // which is imitated here by pointing every mention at a column that does not exist.
  const beforeMigration: KyselyPlugin = {
    transformQuery: ({ node }) =>
      JSON.stringify(node).includes('received_at')
        ? (JSON.parse(
            JSON.stringify(node).replaceAll('received_at', 'not_added_yet'),
          ) as RootOperationNode)
        : node,
    transformResult: async ({ result }) => result,
  };

  it('still marks a paycheck received, takes it back, and compares balances', async () => {
    await paySchedules.create(t.db, ctx, {
      name: 'Job',
      frequency: 'biweekly',
      anchorDate: '2026-11-06',
      usualCents: 50_000,
      accountId: checking,
    });
    await openMonth(t.db, ctx, '2026-11', new Date());
    const [first] = await paychecks.listForMonth(t.db, ctx, '2026-11');
    const db = t.db.withPlugin(beforeMigration);

    await paychecks.markReceived(db, ctx, found(first).id, {
      receivedCents: 50_000,
      receivedDate: '2026-11-17',
    });
    const list = await bankBalances.read(db, ctx, TODAY);
    expect(list.find((a) => a.id === checking)?.sinceCents).toBe(50_000);

    await paychecks.unmarkReceived(db, ctx, found(first).id, TODAY);
    expect((await account(checking)).sinceCents).toBe(0);
  });
});

describe('P4-03 what a logged difference may be', () => {
  it('a paycheck marked before this keeps no time when it is corrected', async () => {
    await paySchedules.create(t.db, ctx, {
      name: 'Job',
      frequency: 'biweekly',
      anchorDate: '2026-11-06',
      usualCents: 50_000,
      accountId: checking,
    });
    await openMonth(t.db, ctx, '2026-11', new Date());
    const [first] = await paychecks.listForMonth(t.db, ctx, '2026-11');
    const received = { receivedCents: 50_000, receivedDate: '2026-11-15' };
    await paychecks.markReceived(t.db, ctx, found(first).id, received);
    await sql`UPDATE paychecks SET received_at = NULL`.execute(t.db);

    await paychecks.markReceived(t.db, ctx, found(first).id, received);

    expect((await account(checking)).sinceCents).toBe(0);
  });

  it.each([
    ['income', 10_000_000_001],
    ['a bill', -10_000_000_001],
  ])('is held to the same limit as any entry, as %s', async (_what, gapCents) => {
    const before = await counts();

    await expect(
      bankBalances.update(t.db, ctx, {
        accountId: checking,
        date: TODAY,
        today: TODAY,
        balanceCents: 124_692 + gapCents,
        log: { gapCents, categoryId },
      }),
    ).rejects.toThrow(InvalidInput);
    expect(await counts()).toEqual(before);
  });
});
