import {
  accounts,
  balanceSnapshots,
  cardStatements,
  categories,
  holdings,
  moneyMoves,
  months,
  recurringBills,
  shareTrades,
  splitSettingItem,
  splitSettings,
} from '@withinmeans/db';
import {
  addMonths,
  monthOfDate,
  REINVEST_BUCKETS,
  yearBalances,
  type BalanceEntry,
  type ReviewMonthInput,
  type YearReviewPageData,
} from '@withinmeans/domain';
import { notStarted, startedMonth } from './dashboard.js';
import { dividendsView } from './dividends.js';
import { householdToday } from './householdToday.js';
import type { MemberContext } from './invitePartner.js';
import { optionTradesView } from './options.js';
import { listPaySchedules } from './paychecks.js';
import { recurringTemplate } from './recurringBills.js';
import { offeredStart } from './startMonth.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

const yearMonths = (year: number) =>
  Array.from({ length: 12 }, (_, i) => addMonths(`${year}-01`, i));

async function reviewMonth(
  ctx: Ctx,
  ym: string,
  status: 'open' | 'closed' | undefined,
): Promise<ReviewMonthInput> {
  if (status === undefined) return { ...notStarted(ym), bills: [] };
  const { month, stored } = await startedMonth(ctx, ym, status);
  return {
    ...month,
    bills: stored.map((b, i) => ({
      // The dashboard's bills are these, one for one.
      ...(month.bills[i] as (typeof month.bills)[number]),
      categoryId: b.category_id,
    })),
  };
}

/** Spec §5.12 "Your balances": what each account held, from the entries kept for it. */
async function balances(ctx: Ctx, year: number, firstYm: string | null) {
  const [list, owned, trades, moves, statements] = await Promise.all([
    accounts.list(ctx.db, ctx.household),
    holdings.list(ctx.db, ctx.household),
    shareTrades.list(ctx.db, ctx.household),
    moneyMoves.list(ctx.db, ctx.household),
    // With last December's, which says what was owed on January 1.
    cardStatements.listForMonths(ctx.db, ctx.household, [`${year - 1}-12`, ...yearMonths(year)]),
  ]);
  const entries = async (accountId: string): Promise<BalanceEntry[]> => {
    const rows = await balanceSnapshots.listForAccount(ctx.db, ctx.household, accountId);
    return rows.map((s) => ({
      date: s.date,
      balanceCents: Number(s.balance_cents),
      recordedAt: s.created_at.toISOString(),
    }));
  };
  const banks = await Promise.all(
    list
      .filter((a) => a.type !== 'brokerage')
      .map(async (a) => ({ name: a.name, entries: await entries(a.id) })),
  );
  const account = list.find((a) => a.type === 'brokerage');
  const brokerage =
    account === undefined && owned.length === 0
      ? null
      : {
          holdings: owned.map((h) => ({
            ticker: h.ticker,
            sharesMicro: Number(h.shares_micro),
            priceCents: Number(h.price_cents),
          })),
          trades: trades.map((t) => ({
            ticker: t.ticker,
            side: t.side,
            sharesMicro: Number(t.shares_micro),
            totalCents: Number(t.total_cents),
            date: t.date,
            recordedAt: t.created_at.toISOString(),
          })),
          cash: account === undefined ? [] : await entries(account.id),
          reinvestMoves: moves
            .filter((m) => REINVEST_BUCKETS.some((bucket) => bucket === m.bucket))
            .map((m) => ({
              ym: m.ym,
              movedCents: Number(m.moved_cents),
              recordedAt: m.created_at.toISOString(),
            })),
        };
  return yearBalances({
    year,
    firstYm,
    accounts: banks,
    brokerage,
    statements: statements.map((s) => ({
      cardId: s.card_id,
      ym: s.ym,
      statementCents: Number(s.statement_cents),
      paidCents: s.paid_cents === null ? null : Number(s.paid_cents),
    })),
  });
}

/**
 * Spec §5.12: the records of a year (this one when none is given) and of the year before. The page
 * does the adding up and the projecting, with the domain.
 */
export async function yearReviewPage(ctx: Ctx, year?: number): Promise<YearReviewPageData> {
  const [today, { trades }, { payments }, settings, stored, kinds, recurring, schedules] =
    await Promise.all([
      householdToday(ctx),
      optionTradesView(ctx),
      dividendsView(ctx),
      splitSettings.list(ctx.db, ctx.household),
      months.list(ctx.db, ctx.household),
      // A closed month keeps its bills in a category since deleted, so those are named too.
      categories.list(ctx.db, ctx.household, { includeArchived: true }),
      recurringBills.list(ctx.db, ctx.household),
      listPaySchedules(ctx),
    ]);
  const shown = year ?? Number(monthOfDate(today).slice(0, 4));
  const status = new Map(stored.map((m) => [m.ym, m.status]));
  const [firstYm = null] = stored.map((m) => m.ym).sort();
  const of = (which: number) =>
    Promise.all(yearMonths(which).map((ym) => reviewMonth(ctx, ym, status.get(ym))));
  const [current, previous, held] = await Promise.all([
    of(shown),
    of(shown - 1),
    balances(ctx, shown, firstYm),
  ]);
  return {
    today,
    year: shown,
    toStart: offeredStart(ctx, stored, today),
    months: current,
    previousMonths: previous,
    trades,
    payments,
    settings: settings.map(splitSettingItem),
    categories: kinds.map((c) => ({ id: c.id, name: c.name, colorIndex: c.color_index })),
    recurring: recurring.map(recurringTemplate),
    schedules,
    ...held,
  };
}
