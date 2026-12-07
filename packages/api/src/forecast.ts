import { bankBalances, bills, households, months, otherIncome } from '@withinmeans/db';
import {
  addCents,
  addMonths,
  billAmountCents,
  plannedCheckingMove,
  type ForecastData,
} from '@withinmeans/domain';
import { previewBills } from './bills.js';
import { monthCards } from './creditCards.js';
import { householdToday } from './householdToday.js';
import { incomePage } from './incomePage.js';
import type { MemberContext } from './invitePartner.js';
import { listPaySchedules, pagePaychecks } from './paychecks.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

type Statuses = ReadonlyMap<string, 'open' | 'closed'>;

/** This month and next: the forecast ends 2 weeks into next month. */
type Window = readonly [string, string];

/**
 * The unpaid bills: those of every month still open up to next month, and a preview of this month
 * or next if it is not started.
 */
async function unpaidBills(
  ctx: Ctx,
  statuses: Statuses,
  window: Window,
  today: string,
): Promise<ForecastData['bills']> {
  const [, next] = window;
  const open = [...statuses].flatMap(([ym, status]) =>
    status === 'open' && ym <= next ? [ym] : [],
  );
  const stored = (
    await Promise.all(open.map((ym) => bills.listForMonth(ctx.db, ctx.household, ym)))
  )
    .flat()
    .filter((b) => b.paid_at === null)
    .map((b) => ({
      name: b.name,
      dueDate: b.due_date,
      amountCents: billAmountCents({
        estimateCents: Number(b.estimate_cents ?? b.actual_cents),
        actualCents: b.actual_cents === null ? null : Number(b.actual_cents),
      }),
      kind: b.kind,
      autopay: b.autopay,
    }));
  const unstarted = window.filter((ym) => !statuses.has(ym));
  const preview = (await Promise.all(unstarted.map((ym) => previewBills(ctx, ym, today))))
    .flat()
    .map((b) => ({
      name: b.name,
      dueDate: b.dueDate,
      amountCents: billAmountCents(b),
      kind: b.kind,
      autopay: b.autopay,
      preview: true,
    }));
  return [...stored, ...preview];
}

/** Paychecks not received yet and one-time income, where they go into primary checking. */
async function checkingDeposits(
  ctx: Ctx,
  statuses: Statuses,
  window: Window,
  today: string,
  checkingId: string,
): Promise<ForecastData['deposits']> {
  const into = (accountId: string | null) => accountId === null || accountId === checkingId;
  const schedules = await listPaySchedules(ctx);
  const paying = new Set(schedules.filter((s) => into(s.accountId)).map((s) => s.id));
  const [paychecks, income] = await Promise.all([
    Promise.all(window.map((ym) => pagePaychecks(ctx, ym, statuses.has(ym), today))),
    Promise.all(window.map((ym) => otherIncome.listForMonth(ctx.db, ctx.household, ym))),
  ]);
  return [
    ...paychecks
      .flat()
      .filter((p) => p.receivedCents === null && paying.has(p.scheduleId))
      .map((p) => ({
        kind: 'paycheck' as const,
        name: p.scheduleName,
        date: p.expectedDate,
        amountCents: p.expectedCents,
      })),
    ...income
      .flat()
      .filter((i) => into(i.account_id))
      .map((i) => ({
        kind: 'income' as const,
        name: i.source,
        date: i.date,
        amountCents: Number(i.amount_cents),
      })),
  ];
}

/**
 * Spec §5.8: what the checking forecast works from. The page does the adding up, with the domain
 * rules. Only reads: a month not started is previewed, never opened.
 */
export async function forecastPage(ctx: Ctx): Promise<ForecastData> {
  const today = await householdToday(ctx);
  const ym = today.slice(0, 7);
  const window: Window = [ym, addMonths(ym, 1)];
  const [household, accounts, stored] = await Promise.all([
    households.getMine(ctx.db, ctx.household),
    bankBalances.read(ctx.db, ctx.household, today),
    months.list(ctx.db, ctx.household),
  ]);
  if (household === undefined) throw new Error('Household not found');
  const cushionCents = Number(household.cushion_cents);
  const checking = accounts.find((a) => a.isPrimaryChecking);
  if (checking === undefined || checking.balanceCents === null || checking.sinceCents === null) {
    return {
      today,
      balanceCents: null,
      cushionCents,
      bills: [],
      cards: [],
      deposits: [],
      move: null,
      missingCards: [],
      nextCardsMissing: false,
    };
  }
  const statuses: Statuses = new Map(stored.map((m) => [m.ym, m.status]));
  const [unpaid, deposits, thisCards, nextCards, income] = await Promise.all([
    unpaidBills(ctx, statuses, window, today),
    checkingDeposits(ctx, statuses, window, today, checking.id),
    monthCards(ctx, window[0]),
    monthCards(ctx, window[1]),
    incomePage(ctx, ym),
  ]);
  return {
    today,
    balanceCents: addCents(checking.balanceCents, checking.sinceCents),
    cushionCents,
    bills: unpaid,
    cards: [...thisCards, ...nextCards].flatMap((row) =>
      row.statement === null || row.statement.paidCents !== null
        ? []
        : [
            {
              name: row.nickname,
              dueDate: row.dueDate,
              plannedCents: row.statement.plannedPaymentCents,
              statementCents: row.statement.statementCents,
            },
          ],
    ),
    deposits,
    nextCardsMissing: false,
    move: plannedCheckingMove(income),
    missingCards: thisCards.filter((row) => row.statement === null).map((row) => row.nickname),
  };
}
