import {
  bills,
  months,
  recurringBills,
  splitSettingItem,
  splitSettings,
  startMonth,
} from '@withinmeans/db';
import {
  billsForMonth,
  incomeMonth,
  monthToStart,
  paychecksForMonth,
  splitSetFor,
  sumCents,
  weeksNotMoved,
  type MonthToStart,
  type StartMonthData,
  type StartMonthInput,
} from '@withinmeans/domain';
import { monthCards } from './creditCards.js';
import { translated } from './errors.js';
import { householdToday } from './householdToday.js';
import { incomePage } from './incomePage.js';
import type { MemberContext } from './invitePartner.js';
import { listPaychecks, listPaySchedules, type PayScheduleView } from './paychecks.js';

type Ctx = Pick<MemberContext, 'db' | 'household' | 'clock'>;

export interface StartMonthView {
  /** "YYYY-MM-DD" in the household's time zone. */
  today: string;
  /** Null when there is no month to start yet. */
  start: StartMonthData | null;
}

/** The month a page offers to start: none to a view-only member, who cannot (T21). */
export function offeredStart(
  ctx: Ctx,
  stored: readonly { ym: string; status: 'open' | 'closed' }[],
  today: string,
): MonthToStart | null {
  return ctx.household.role === 'view' ? null : monthToStart(stored, today);
}

/** The bills `to` holds, or will be set up with. */
async function nextBills(ctx: Ctx, to: string, started: boolean) {
  const [stored, recurring] = await Promise.all([
    bills.listForMonth(ctx.db, ctx.household, to),
    started ? [] : recurringBills.list(ctx.db, ctx.household),
  ]);
  const toBeMade = billsForMonth(
    recurring.map((r) => ({
      id: r.id,
      name: r.name,
      estimateCents: Number(r.estimate_cents),
      dueDay: r.due_day,
      categoryId: r.category_id,
      startYm: r.start_ym,
      endYm: r.end_ym,
    })),
    to,
  );
  return [
    ...stored.map((b) => ({
      name: b.name,
      dueDate: b.due_date,
      amountCents: Number(b.actual_cents ?? b.estimate_cents),
    })),
    ...toBeMade.map((b) => ({ name: b.name, dueDate: b.dueDate, amountCents: b.estimateCents })),
  ];
}

/** The paychecks `to` expects, or will once it is set up. */
async function nextPaychecks(ctx: Ctx, to: string, started: boolean) {
  const schedules = await listPaySchedules(ctx);
  const expected = started ? await listPaychecks(ctx, to) : paychecksForMonth(schedules, to);
  return expected.map((p) => {
    // Every paycheck comes from one of the household's schedules.
    const schedule = schedules.find((one) => one.id === p.scheduleId) as PayScheduleView;
    return {
      scheduleName: schedule.name,
      frequency: schedule.frequency,
      expectedDate: p.expectedDate,
      expectedCents: p.expectedCents,
    };
  });
}

async function startData(ctx: Ctx, start: MonthToStart, started: boolean): Promise<StartMonthData> {
  const { from, to } = start;
  const [fromBills, fromPaychecks, fromCards, toCards, income, settings, comingBills, comingPay] =
    await Promise.all([
      bills.listForMonth(ctx.db, ctx.household, from),
      listPaychecks(ctx, from),
      monthCards(ctx, from),
      monthCards(ctx, to),
      incomePage(ctx, from),
      splitSettings.list(ctx.db, ctx.household),
      nextBills(ctx, to, started),
      nextPaychecks(ctx, to, started),
    ]);
  const { moves } = incomeMonth(income);
  // With no splits nothing can be moved, so what came in only passes through.
  const carryOut = moves?.carryOut ?? income.carryIn;
  return {
    ...start,
    bills: fromBills
      .filter((b) => b.paid_at === null)
      .map((b) => ({
        id: b.id,
        name: b.name,
        dueDate: b.due_date,
        amountCents: Number(b.actual_cents ?? b.estimate_cents),
        kind: b.kind,
      })),
    paychecks: fromPaychecks
      .filter((p) => p.receivedCents === null)
      .map((p) => ({
        id: p.id,
        scheduleName: p.scheduleName,
        expectedDate: p.expectedDate,
        expectedCents: p.expectedCents,
      })),
    cardsMissing: fromCards.filter((c) => c.statement === null).map((c) => c.nickname),
    weeksNotMoved: moves === undefined ? [] : weeksNotMoved(moves, from),
    carryOut,
    carryOutCents: sumCents(Object.values(carryOut)),
    cardsCarried: toCards
      .filter((c) => c.carriedCents > 0)
      .map((c) => ({ nickname: c.nickname, cents: c.carriedCents })),
    nextBills: comingBills,
    nextPaychecks: comingPay,
    splits: splitSetFor(settings.map(splitSettingItem), to) ?? null,
  };
}

/** Spec §5.11, §6.8: the month waiting to be wrapped up, and what starting the next one does. */
export async function startMonthPage(ctx: Ctx): Promise<StartMonthView> {
  const [today, stored] = await Promise.all([
    householdToday(ctx),
    months.list(ctx.db, ctx.household),
  ]);
  const start = monthToStart(stored, today);
  if (start === null) return { today, start: null };
  const started = stored.some((m) => m.ym === start.to);
  return { today, start: await startData(ctx, start, started) };
}

export const startNextMonth = (ctx: Ctx, input: StartMonthInput) =>
  translated(async () =>
    startMonth(ctx.db, ctx.household, {
      ...input,
      today: await householdToday(ctx),
      at: new Date(ctx.clock.now().epochMilliseconds),
    }),
  );
