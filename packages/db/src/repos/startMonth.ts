import {
  monthEnd,
  monthStart,
  monthToStart,
  movedBillDate,
  movedPaycheckDate,
  type MonthToStart,
  type StartMonthInput,
} from '@withinmeans/domain';
import type { Transaction } from 'kysely';
import {
  assertCanWrite,
  Conflict,
  InvalidInput,
  NotFound,
  type HouseholdContext,
} from '../context.js';
import type { Database, DB } from '../db.js';
import { lockHouseholdMonths } from './monthBills.js';
import { writeCarryIns } from './moneyMoves.js';
import { isUnlocked } from './months.js';
import { openMonthIn } from './openMonth.js';
import { assertCents, assertDate, inTransaction } from './shared.js';

type Choices = Pick<StartMonthInput, 'bills' | 'paychecks'>;

const GONE = 'That bill or paycheck is no longer waiting. Reload and check the list.';

/** Every choice must be about an item that is still open. */
function assertWaiting(chosen: readonly { id: string }[], waiting: readonly { id: string }[]) {
  const ids = new Set(waiting.map((w) => w.id));
  if (chosen.some((c) => !ids.has(c.id))) throw new NotFound(GONE);
}

/** Spec §5.11 step 1: the unpaid bills of `from`. One with no choice moves. */
async function wrapUpBills(
  trx: Transaction<DB>,
  ctx: HouseholdContext,
  { from, to }: MonthToStart,
  chosen: Choices['bills'],
  at: Date,
): Promise<void> {
  const listed = await trx
    .selectFrom('bills')
    .select('id')
    .where('household_id', '=', ctx.householdId)
    .where('ym', '=', from)
    .where('paid_at', 'is', null)
    .execute();
  const waiting = [];
  for (const { id } of listed) {
    // Aurora DSQL locks rows only by their key, so one at a time, and read again once locked.
    const bill = await trx
      .selectFrom('bills')
      .select(['id', 'estimate_cents', 'actual_cents', 'paid_at'])
      .where('household_id', '=', ctx.householdId)
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (bill?.paid_at === null) waiting.push(bill);
  }
  assertWaiting(chosen, waiting);
  for (const bill of waiting) {
    const amount = bill.actual_cents ?? bill.estimate_cents;
    // A bill that came to $0 has nothing owed to move.
    const choice = chosen.find((c) => c.id === bill.id)?.choice ?? (amount === 0 ? 'paid' : 'move');
    if (choice === 'drop') {
      await trx
        .deleteFrom('bills')
        .where('household_id', '=', ctx.householdId)
        .where('id', '=', bill.id)
        .execute();
      continue;
    }
    await trx
      .updateTable('bills')
      .set(
        // Moving a $0 bill would make a one-time bill that can't be edited.
        choice === 'paid' || amount === 0
          ? { actual_cents: amount, paid_at: at }
          : // Moved, it is a bill of its own: the new month has its own recurring one.
            {
              ym: to,
              due_date: movedBillDate(to),
              recurring_bill_id: null,
              kind: 'one_time' as const,
              estimate_cents: amount,
              actual_cents: null,
            },
      )
      .where('household_id', '=', ctx.householdId)
      .where('id', '=', bill.id)
      .execute();
  }
}

/** Spec §5.11 step 1: the paychecks of `from` not marked received. One with no choice moves. */
async function wrapUpPaychecks(
  trx: Transaction<DB>,
  ctx: HouseholdContext,
  { from, to }: MonthToStart,
  chosen: Choices['paychecks'],
  at: Date,
): Promise<void> {
  const listed = await trx
    .selectFrom('paychecks')
    .select('id')
    .where('household_id', '=', ctx.householdId)
    .where('expected_date', '>=', monthStart(from))
    .where('expected_date', '<=', monthEnd(from))
    .where('received_cents', 'is', null)
    .orderBy('expected_date')
    .execute();
  const waiting = [];
  for (const { id } of listed) {
    // Locked one at a time by key, like the bills.
    const pay = await trx
      .selectFrom('paychecks')
      .selectAll()
      .where('household_id', '=', ctx.householdId)
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (pay?.received_cents === null) waiting.push(pay);
  }
  assertWaiting(chosen, waiting);
  for (const pay of waiting) {
    const made = chosen.find((c) => c.id === pay.id);
    if (made?.choice === 'drop') {
      await trx
        .deleteFrom('paychecks')
        .where('household_id', '=', ctx.householdId)
        .where('id', '=', pay.id)
        .execute();
      continue;
    }
    let values;
    if (made?.choice === 'received') {
      values = {
        received_cents: made.receivedCents,
        received_date: made.receivedDate,
        received_at: at,
      };
    } else {
      // A schedule has one paycheck a date.
      const taken = await trx
        .selectFrom('paychecks')
        .select('expected_date')
        .where('household_id', '=', ctx.householdId)
        .where('schedule_id', '=', pay.schedule_id)
        .execute();
      values = {
        // Moved again, it still remembers its first payday.
        moved_from: pay.moved_from ?? pay.expected_date,
        expected_date: movedPaycheckDate(
          to,
          taken.map((p) => p.expected_date),
        ),
      };
    }
    await trx
      .updateTable('paychecks')
      .set(values)
      .where('household_id', '=', ctx.householdId)
      .where('id', '=', pay.id)
      .execute();
  }
}

/**
 * Spec §5.11 "Start {next month}", in one transaction: opens the next month (if it is not open
 * already) with its carry-ins, applies the wrap-up choices and closes the month before.
 */
export async function startMonth(
  db: Database,
  ctx: HouseholdContext,
  input: StartMonthInput & { today: string; at: Date },
): Promise<MonthToStart> {
  assertCanWrite(ctx);
  assertDate(input.today);
  for (const pay of input.paychecks) {
    if (pay.choice !== 'received') continue;
    assertCents(pay.receivedCents);
    if (pay.receivedCents <= 0) throw new InvalidInput('the amount must be more than zero');
    assertDate(pay.receivedDate);
  }
  return inTransaction(db, async (trx) => {
    await lockHouseholdMonths(trx, ctx);
    // Locked, so that nothing changes in the month while it is wrapped up.
    const listed = await trx
      .selectFrom('months')
      .select(['ym', 'status', 'closed_at'])
      .where('household_id', '=', ctx.householdId)
      .execute();
    const offered = monthToStart(
      listed.map((m) => ({ ym: m.ym, status: m.status, unlocked: isUnlocked(m) })),
      input.today,
    );
    // Aurora DSQL locks rows only by their key: the month to close, then read again.
    const locked =
      offered &&
      (await trx
        .selectFrom('months')
        .select('status')
        .where('household_id', '=', ctx.householdId)
        .where('ym', '=', offered.from)
        .forUpdate()
        .executeTakeFirst());
    const start = locked?.status === 'open' ? offered : null;
    if (start === null || start.from !== input.from) {
      // A bill named from another household looks the same as one that is not there.
      assertWaiting([...input.bills, ...input.paychecks], []);
      throw new Conflict('That month is not waiting to be wrapped up. Reload the page.');
    }
    const { created } = await openMonthIn(trx, ctx, start.to, input.at);
    // A month opened early has no carry-ins yet, or old ones.
    if (!created) await writeCarryIns(trx, ctx, start.to);
    await wrapUpBills(trx, ctx, start, input.bills, input.at);
    await wrapUpPaychecks(trx, ctx, start, input.paychecks, input.at);
    await trx
      .updateTable('months')
      .set({ status: 'closed', closed_at: input.at })
      .where('household_id', '=', ctx.householdId)
      .where('ym', '=', start.from)
      .execute();
    return start;
  });
}
