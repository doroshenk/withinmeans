import {
  bankFlows,
  flowsSinceCents,
  gapChoice,
  gapEntryName,
  MAX_BILL_CENTS,
  MAX_OTHER_INCOME_CENTS,
  reconcile,
  monthOfDate,
} from '@withinmeans/domain';
import { sql, type Transaction } from 'kysely';
import {
  assertCanWrite,
  Conflict,
  InvalidInput,
  NotFound,
  type HouseholdContext,
} from '../context.js';
import type { Database, DB } from '../db.js';
import { assertCents, assertMonthNotClosed, assertRealDate, inTransaction } from './shared.js';

export interface BankBalance {
  id: string;
  name: string;
  type: 'checking' | 'savings' | 'cash';
  isPrimaryChecking: boolean;
  balanceCents: number | null;
  /** 'YYYY-MM-DD' of that balance. */
  balanceDate: string | null;
  /** What has been recorded in or out since that balance; null with no balance yet. */
  sinceCents: number | null;
}

export interface BalanceUpdate {
  accountId: string;
  /** 'YYYY-MM-DD' of the new balance. */
  date: string;
  balanceCents: number;
  /** 'YYYY-MM-DD' in the household's time zone. */
  today: string;
  /** Also logs the gap the user was shown; a missing amount needs a category for its bill. */
  log?: { gapCents: number; categoryId?: string };
}

/** The active bank accounts with their latest balance and what was recorded since it. */
async function readIn(
  trx: Transaction<DB>,
  ctx: HouseholdContext,
  today: string,
): Promise<BankBalance[]> {
  const rows = await trx
    .selectFrom('accounts')
    .select(['id', 'name', 'type', 'is_primary_checking'])
    .where('household_id', '=', ctx.householdId)
    .where('type', '!=', 'brokerage')
    .where('archived_at', 'is', null)
    .orderBy('created_at')
    .orderBy('id')
    .execute();
  const accounts = rows.map((a) => ({
    id: a.id,
    name: a.name,
    type: a.type as BankBalance['type'],
    isPrimaryChecking: a.is_primary_checking,
  }));
  if (accounts.length === 0) return [];
  const snapshots = await trx
    .selectFrom('balance_snapshots')
    .select(['account_id', 'balance_cents', 'date', 'created_at'])
    .where('household_id', '=', ctx.householdId)
    .where(
      'account_id',
      'in',
      accounts.map((a) => a.id),
    )
    .orderBy('date', 'desc')
    .orderBy('created_at', 'desc')
    .execute();
  const latest = new Map(
    accounts.flatMap((a) => {
      const found = snapshots.find((s) => s.account_id === a.id);
      return found === undefined ? [] : [[a.id, found] as const];
    }),
  );
  const flows = bankFlows({ accounts, ...(await records(trx, ctx, [...latest.values()])) });
  return accounts.map((account) => {
    const snapshot = latest.get(account.id);
    if (snapshot === undefined) {
      return { ...account, balanceCents: null, balanceDate: null, sinceCents: null };
    }
    return {
      ...account,
      balanceCents: Number(snapshot.balance_cents),
      balanceDate: snapshot.date,
      sinceCents: flowsSinceCents(
        flows,
        account.id,
        { date: snapshot.date, recordedAt: snapshot.created_at.toISOString() },
        today,
      ),
    };
  });
}

/** What may have moved money since the oldest of these balances was entered. */
async function records(
  trx: Transaction<DB>,
  ctx: HouseholdContext,
  snapshots: readonly { date: string; created_at: Date }[],
) {
  const none = { paidBills: [], paidCards: [], paychecks: [], otherIncome: [], moves: [] };
  const [first] = snapshots;
  if (first === undefined) return none;
  const since = snapshots.reduce(
    (at, s) => (s.created_at < at ? s.created_at : at),
    first.created_at,
  );
  const from = snapshots.reduce((date, s) => (s.date < date ? s.date : date), first.date);
  const bills = await trx
    .selectFrom('bills')
    .select(['actual_cents', 'estimate_cents', 'paid_at'])
    .where('household_id', '=', ctx.householdId)
    .where('paid_at', '>', since)
    .execute();
  const cards = await trx
    .selectFrom('card_statements')
    .select(['paid_cents', 'paid_at'])
    .where('household_id', '=', ctx.householdId)
    .where('paid_at', '>', since)
    .execute();
  const paychecks = await trx
    .selectFrom('paychecks')
    .innerJoin('pay_schedules', (join) =>
      join
        .onRef('pay_schedules.id', '=', 'paychecks.schedule_id')
        .onRef('pay_schedules.household_id', '=', 'paychecks.household_id'),
    )
    // Every column rather than naming `received_at`: a deploy runs this before the migration
    // that adds it.
    .selectAll('paychecks')
    .select('pay_schedules.account_id')
    .where('paychecks.household_id', '=', ctx.householdId)
    .where('paychecks.received_date', '>=', from)
    .execute();
  const income = await trx
    .selectFrom('other_income')
    .select(['account_id', 'amount_cents', 'date', 'created_at'])
    .where('household_id', '=', ctx.householdId)
    .where('date', '>=', from)
    .execute();
  const moves = await trx
    .selectFrom('money_moves')
    .select(['bucket', 'moved_cents', 'created_at'])
    .where('household_id', '=', ctx.householdId)
    .where('bucket', 'in', ['checking', 'savings'])
    .where('created_at', '>', since)
    .execute();
  return {
    // The queries leave out unpaid and unreceived rows; the guards only tell TypeScript so.
    paidBills: bills.flatMap((b) =>
      b.paid_at === null
        ? []
        : [
            {
              amountCents: Number(b.actual_cents ?? b.estimate_cents ?? 0),
              recordedAt: b.paid_at.toISOString(),
            },
          ],
    ),
    paidCards: cards.flatMap((c) =>
      c.paid_at === null
        ? []
        : [{ amountCents: Number(c.paid_cents), recordedAt: c.paid_at.toISOString() }],
    ),
    paychecks: paychecks.flatMap((p) =>
      p.received_date === null
        ? []
        : [
            {
              accountId: p.account_id,
              amountCents: Number(p.received_cents),
              date: p.received_date,
              recordedAt: p.received_at?.toISOString() ?? null,
            },
          ],
    ),
    otherIncome: income.map((i) => ({
      accountId: i.account_id,
      amountCents: Number(i.amount_cents),
      date: i.date,
      recordedAt: i.created_at.toISOString(),
    })),
    moves: moves.map((m) => ({
      bucket: m.bucket as 'checking' | 'savings',
      amountCents: Number(m.moved_cents),
      recordedAt: m.created_at.toISOString(),
    })),
  };
}

/**
 * Logs the gap as a paid one-time bill or as one-time income. It is saved in the same transaction
 * as the new balance and at the same moment, so the next comparison does not count it again.
 */
async function logGap(
  trx: Transaction<DB>,
  ctx: HouseholdContext,
  account: BankBalance,
  input: BalanceUpdate & { log: NonNullable<BalanceUpdate['log']> },
): Promise<void> {
  const { today, balanceCents, log } = input;
  if (input.date !== today) throw new InvalidInput('only today’s balance can log a difference');
  if (account.balanceCents === null || account.sinceCents === null) {
    throw new InvalidInput('this account has no balance to compare with yet');
  }
  const { gapCents } = reconcile({
    lastCents: account.balanceCents,
    sinceCents: account.sinceCents,
    enteredCents: balanceCents,
  });
  if (gapCents !== log.gapCents) {
    throw new Conflict('Something changed since you looked. Check the difference again.');
  }
  const choice = gapChoice(gapCents, account.isPrimaryChecking);
  if (choice === null) throw new InvalidInput('there is nothing to log for this account');
  const limitCents = choice === 'bill' ? MAX_BILL_CENTS : MAX_OTHER_INCOME_CENTS;
  if (Math.abs(gapCents) > limitCents) {
    throw new InvalidInput('the difference is too large to log: check the balance');
  }
  const ym = monthOfDate(today);
  const name = gapEntryName(account.name);
  if (choice === 'income') {
    await assertMonthNotClosed(trx, ctx, ym);
    await trx
      .insertInto('other_income')
      .values({
        household_id: ctx.householdId,
        date: today,
        source: name,
        type: 'other',
        amount_cents: gapCents,
        account_id: account.id,
        note: null,
      })
      .execute();
    return;
  }
  if (log.categoryId === undefined) throw new InvalidInput('pick a category for the bill');
  const category = await trx
    .selectFrom('categories')
    .select('id')
    .where('id', '=', log.categoryId)
    .where('household_id', '=', ctx.householdId)
    .where('archived_at', 'is', null)
    .forUpdate()
    .executeTakeFirst();
  if (category === undefined) throw new NotFound('Category not found');
  await assertMonthNotClosed(trx, ctx, ym);
  await trx
    .insertInto('bills')
    .values({
      household_id: ctx.householdId,
      ym,
      recurring_bill_id: null,
      name,
      category_id: category.id,
      due_date: today,
      estimate_cents: -gapCents,
      actual_cents: -gapCents,
      paid_at: sql<Date>`now()`,
      kind: 'one_time',
    })
    .execute();
}

export const bankBalances = {
  /** Spec §5.8: the bank accounts, each with what the expected balance is made of. */
  async read(db: Database, ctx: HouseholdContext, today: string): Promise<BankBalance[]> {
    assertRealDate(today);
    return inTransaction(db, (trx) => readIn(trx, ctx, today), 'repeatable read');
  },

  /** Spec §5.8 "Update balance": the new balance, and the gap logged if asked, all or nothing. */
  async update(db: Database, ctx: HouseholdContext, input: BalanceUpdate): Promise<void> {
    assertCanWrite(ctx);
    assertRealDate(input.date);
    assertRealDate(input.today);
    assertCents(input.balanceCents);
    await inTransaction(db, async (trx) => {
      // Touch the household row so two saves at once conflict and retry (DSQL optimistic
      // concurrency); otherwise both could log the same gap.
      await trx
        .updateTable('households')
        .set({ id: ctx.householdId })
        .where('id', '=', ctx.householdId)
        .execute();
      const account = (await readIn(trx, ctx, input.today)).find((a) => a.id === input.accountId);
      if (account === undefined) throw new NotFound('Account not found');
      if (input.log !== undefined) {
        await logGap(trx, ctx, account, { ...input, log: input.log });
      }
      await trx
        .insertInto('balance_snapshots')
        .values({
          household_id: ctx.householdId,
          account_id: account.id,
          date: input.date,
          balance_cents: input.balanceCents,
          note: '',
        })
        .execute();
    });
  },
};
