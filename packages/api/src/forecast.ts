import { bankBalances, bills, households, months, otherIncome } from '@withinmeans/db';
import {
  addCents,
  addMonths,
  billAmountCents,
  forecastEnd,
  plannedCheckingMove,
  type ForecastData,
  monthOfDate,
} from '@withinmeans/domain';
import { previewBills } from './bills.js';
import { monthCards } from './creditCards.js';
import { householdToday } from './householdToday.js';
import { incomePage } from './incomePage.js';
import type { MemberContext } from './invitePartner.js';
import { listPaySchedules, pagePaychecks } from './paychecks.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export type Statuses = ReadonlyMap<string, 'open' | 'closed'>;

/** This month and next: the forecast ends 2 weeks into next month. */
export type Window = readonly [string, string];

/**
 * The unpaid bills of every month up to next month that isn't closed (a month not started can
 * already hold one-time bills), and the recurring bills a month not started will get.
 */
export async function unpaidBills(
  ctx: Ctx,
  statuses: Statuses,
  window: Window,
  today: string,
): Promise<(ForecastData['bills'][number] & { id: string | null })[]> {
  const [, next] = window;
  const unstarted = window.filter((ym) => !statuses.has(ym));
  const open = [...statuses].flatMap(([ym, status]) =>
    status === 'open' && ym <= next ? [ym] : [],
  );
  const stored = (
    await Promise.all(
      [...open, ...unstarted].map((ym) => bills.listForMonth(ctx.db, ctx.household, ym)),
    )
  )
    .flat()
    .filter((b) => b.paid_at === null)
    .map((b) => ({
      id: b.id,
      name: b.name,
      dueDate: b.due_date,
      amountCents: billAmountCents({
        estimateCents: Number(b.estimate_cents ?? b.actual_cents),
        actualCents: b.actual_cents === null ? null : Number(b.actual_cents),
      }),
      kind: b.kind,
      autopay: b.autopay,
    }));
  const preview = (await Promise.all(unstarted.map((ym) => previewBills(ctx, ym, today))))
    .flat()
    .map((b) => ({
      id: null,
      name: b.name,
      dueDate: b.dueDate,
      amountCents: billAmountCents(b),
      kind: b.kind,
      autopay: b.autopay,
      preview: true,
    }));
  return [...stored, ...preview];
}

/**
 * Paychecks not received yet (or received with a date still to come) and one-time income, where
 * they go into primary checking.
 */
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
      .filter((p) => paying.has(p.scheduleId))
      .flatMap((p) => {
        const paycheck = { kind: 'paycheck' as const, name: p.scheduleName };
        if (p.receivedDate === null || p.receivedCents === null) {
          return [{ ...paycheck, date: p.expectedDate, amountCents: p.expectedCents }];
        }
        // The expected balance leaves out money dated ahead, so it is still to come.
        if (p.receivedDate <= today) return [];
        return [
          { ...paycheck, date: p.receivedDate, amountCents: p.receivedCents, received: true },
        ];
      }),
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
 * The card statements still to be paid, by calendar month: this month's and each one the forecast
 * reaches, and last month's while the card has no newer one (a newer balance includes what was
 * carried).
 */
export async function cardsToPay(ctx: Ctx, today: string) {
  const thisYm = today.slice(0, 7);
  const lastYm = addMonths(thisYm, -1);
  const end = forecastEnd(today);
  const yms: string[] = [];
  for (let ym = thisYm; ym <= end.slice(0, 7); ym = addMonths(ym, 1)) yms.push(ym);
  const [last, ahead] = await Promise.all([
    monthCards(ctx, lastYm),
    Promise.all(yms.map(async (ym) => ({ ym, rows: await monthCards(ctx, ym) }))),
  ]);
  const entered = new Set(
    ahead.flatMap(({ rows }) =>
      rows.flatMap((row) => (row.statement === null ? [] : [row.cardId])),
    ),
  );
  const months = [{ ym: lastYm, rows: last.filter((row) => !entered.has(row.cardId)) }, ...ahead];
  const without = (wanted: (ym: string) => boolean) =>
    ahead
      .filter(({ ym }) => wanted(ym))
      .flatMap(({ rows }) => rows.filter((row) => row.statement === null));
  return {
    cards: months.flatMap(({ ym, rows }) =>
      rows.flatMap((row) =>
        row.statement === null || row.statement.paidCents !== null
          ? []
          : [
              {
                cardId: row.cardId,
                ym,
                name: row.nickname,
                dueDate: row.dueDate,
                plannedCents: row.statement.plannedPaymentCents,
                statementCents: row.statement.statementCents,
              },
            ],
      ),
    ),
    missingCards: without((ym) => ym === thisYm).map((row) => row.nickname),
    nextCardsMissing: without((ym) => ym > thisYm).some((row) => row.dueDate <= end),
  };
}

/**
 * Spec §5.8: what the checking forecast works from. The page does the adding up, with the domain
 * rules. Only reads: a month not started is previewed, never opened.
 */
export async function forecastPage(ctx: Ctx): Promise<ForecastData> {
  const today = await householdToday(ctx);
  const ym = monthOfDate(today);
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
  const [unpaid, deposits, cards, income] = await Promise.all([
    unpaidBills(ctx, statuses, window, today),
    checkingDeposits(ctx, statuses, window, today, checking.id),
    cardsToPay(ctx, today),
    incomePage(ctx, ym),
  ]);
  return {
    today,
    balanceCents: addCents(checking.balanceCents, checking.sinceCents),
    cushionCents,
    bills: unpaid.map(({ name, dueDate, amountCents, kind, autopay, preview }) => ({
      name,
      dueDate,
      amountCents,
      kind,
      autopay,
      ...(preview === true && { preview }),
    })),
    deposits,
    ...cards,
    cards: cards.cards.map(({ name, dueDate, plannedCents, statementCents }) => ({
      name,
      dueDate,
      plannedCents,
      statementCents,
    })),
    move: plannedCheckingMove(income),
  };
}
