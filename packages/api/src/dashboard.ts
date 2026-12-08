import { bills, months, otherIncome, splitSettingItem, splitSettings } from '@withinmeans/db';
import {
  addMonths,
  cardCashflow,
  checkingMoved,
  type DashboardData,
  type DashboardMonth,
  monthOfDate,
} from '@withinmeans/domain';
import { monthCards } from './creditCards.js';
import { dividendsView } from './dividends.js';
import { householdToday } from './householdToday.js';
import type { MemberContext } from './invitePartner.js';
import { monthMoveItems } from './moneyMoves.js';
import { optionTradesView } from './options.js';
import { offeredStart } from './startMonth.js';
import { listPaychecks } from './paychecks.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

/** A month that has not been started counts for nothing: its preview is not money in or out. */
export const notStarted = (ym: string): DashboardMonth => ({
  ym,
  status: 'not-started',
  bills: [],
  paychecks: [],
  otherIncome: [],
  cards: [],
  checkingMovedCents: 0,
});

/** A started month's records, with the stored bills for what needs more of them. */
export async function startedMonth(ctx: Ctx, ym: string, status: 'open' | 'closed') {
  const [stored, paychecks, income, cards, moves] = await Promise.all([
    bills.listForMonth(ctx.db, ctx.household, ym),
    listPaychecks(ctx, ym),
    otherIncome.listForMonth(ctx.db, ctx.household, ym),
    monthCards(ctx, ym),
    monthMoveItems(ctx, ym),
  ]);
  const month: DashboardMonth = {
    ym,
    status,
    bills: stored.map((b) => ({
      name: b.name,
      // A bill with no estimate shows its actual amount.
      estimateCents: Number(b.estimate_cents ?? b.actual_cents),
      actualCents: b.actual_cents === null ? null : Number(b.actual_cents),
      kind: b.kind,
    })),
    paychecks: paychecks.map((p) => ({
      expectedCents: p.expectedCents,
      receivedCents: p.receivedCents,
    })),
    otherIncome: income.map((i) => ({ amountCents: Number(i.amount_cents) })),
    cards: cardCashflow(cards),
    checkingMovedCents: checkingMoved(moves),
  };
  return { month, stored };
}

/**
 * Spec §6.1: the Dashboard's year (this year when none is given). It hands over each started
 * month's records and the investment records once; the page does the adding up, with the domain.
 */
export async function dashboardPage(ctx: Ctx, year?: number): Promise<DashboardData> {
  const [today, { trades }, { payments }, settings, stored] = await Promise.all([
    householdToday(ctx),
    optionTradesView(ctx),
    dividendsView(ctx),
    splitSettings.list(ctx.db, ctx.household),
    months.list(ctx.db, ctx.household),
  ]);
  const shown = year ?? Number(monthOfDate(today).slice(0, 4));
  const status = new Map(stored.map((m) => [m.ym, m.status]));
  const list = await Promise.all(
    Array.from({ length: 12 }, (_, i) => {
      const ym = addMonths(`${shown}-01`, i);
      const state = status.get(ym);
      return state === undefined
        ? notStarted(ym)
        : startedMonth(ctx, ym, state).then((records) => records.month);
    }),
  );
  return {
    today,
    year: shown,
    toStart: offeredStart(ctx, stored, today),
    months: list,
    trades,
    payments,
    settings: settings.map(splitSettingItem),
  };
}
