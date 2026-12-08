import { z } from 'zod';
import { MAX_BILL_CENTS, type BillKind } from './billsPage';
import { addMonths, monthStart, shiftDays, weeksIn, type Week, type YearMonth } from './dates';
import { percentOf, sumCents, type Cents } from './money';
import type { MonthMoves } from './moneyMoves';
import { BUCKETS, type BucketAmounts, type SplitSet } from './splits';

/** A month the household has started. */
export interface StartedMonth {
  ym: YearMonth;
  status: 'open' | 'closed';
  /** Closed once and opened again with "Unlock". */
  unlocked: boolean;
}

/** What "Start {to}" would do: wrap up `from` and open `to`. */
export interface MonthToStart {
  from: YearMonth;
  to: YearMonth;
}

/**
 * Spec §5.11: the oldest open month whose next month has begun, so months are wrapped up one at a
 * time and in order. A next month already opened still counts (the month before it has not been
 * wrapped up); one already closed does not. An unlocked month is never wrapped up again: it is
 * locked.
 */
export function monthToStart(months: readonly StartedMonth[], today: string): MonthToStart | null {
  const closed = new Set(months.filter((m) => m.status === 'closed').map((m) => m.ym));
  const [from] = months
    .filter((m) => m.status === 'open' && !m.unlocked)
    .map((m) => m.ym)
    .filter((ym) => {
      const to = addMonths(ym, 1);
      // "YYYY-MM-DD" strings sort in calendar order.
      return today >= monthStart(to) && !closed.has(to);
    })
    .sort();
  return from === undefined ? null : { from, to: addMonths(from, 1) };
}

/** A bill moved to `to` is due on its 1st: a date both one-time and monthly bills may have. */
export function movedBillDate(to: YearMonth): string {
  return `${to}-01`;
}

/**
 * A paycheck moved to `to` is expected on its first day, which has come, or on the next day its
 * schedule has no paycheck already.
 */
export function movedPaycheckDate(to: YearMonth, taken: readonly string[]): string {
  let date = monthStart(to);
  while (taken.includes(date)) date = shiftDays(date, 1);
  return date;
}

/** "3 of 7 handled": the bills and paychecks that have a choice. */
export function wrapUpProgress(
  items: readonly string[],
  chosen: ReadonlySet<string>,
): { handled: number; total: number; pct: number } {
  const handled = items.filter((id) => chosen.has(id)).length;
  const total = items.length;
  return { handled, total, pct: total === 0 ? 100 : percentOf(handled, total) };
}

/** The weeks with money available in a bucket that has not been checked off. */
export function weeksNotMoved(month: MonthMoves, ym: YearMonth): Week[] {
  return weeksIn(ym).filter((week) =>
    BUCKETS.some((bucket) => {
      const row = month.weeks[week].buckets[bucket];
      return !row.done && row.availableCents > 0;
    }),
  );
}

/** Spec §5.11: a biweekly paycheck that pays three times in the month gets a note. */
export function extraPaydayNotes(
  paychecks: readonly { scheduleName: string; frequency: string }[],
): string[] {
  const names = paychecks.filter((p) => p.frequency === 'biweekly').map((p) => p.scheduleName);
  return [...new Set(names)]
    .filter((name) => names.filter((n) => n === name).length >= 3)
    .map((name) => `${name}: 3 paydays`);
}

const id = z.uuid();

/** One month, for Unlock and Lock. */
export const monthLockInput = z.object({ ym: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });

export const startMonthInput = z.object({
  from: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  bills: z.array(z.object({ id, choice: z.enum(['paid', 'move', 'drop']) })),
  paychecks: z.array(
    z.discriminatedUnion('choice', [
      z.object({
        id,
        choice: z.literal('received'),
        receivedCents: z.number().int().min(1).max(MAX_BILL_CENTS),
        receivedDate: z.iso.date(),
      }),
      z.object({ id, choice: z.enum(['move', 'drop']) }),
    ]),
  ),
});

export type StartMonthInput = z.infer<typeof startMonthInput>;

export interface WrapUpBill {
  id: string;
  name: string;
  dueDate: string;
  amountCents: Cents;
  kind: BillKind;
}

export interface WrapUpPaycheck {
  id: string;
  scheduleName: string;
  expectedDate: string;
  expectedCents: Cents;
}

/** Everything the Start flow shows (spec §5.11, §6.8). */
export interface StartMonthData extends MonthToStart {
  /** `from`'s unpaid bills. */
  bills: WrapUpBill[];
  /** `from`'s paychecks not marked received. */
  paychecks: WrapUpPaycheck[];
  /** Cards with no balance entered for `from`. */
  cardsMissing: string[];
  weeksNotMoved: Week[];
  carryOut: BucketAmounts;
  carryOutCents: Cents;
  /** Unpaid card balances `from` carries into `to`. */
  cardsCarried: { nickname: string; cents: Cents }[];
  /** What `to` has, or will be set up with. */
  nextBills: { name: string; dueDate: string; amountCents: Cents }[];
  nextPaychecks: {
    scheduleName: string;
    frequency: string;
    expectedDate: string;
    expectedCents: Cents;
  }[];
  /** `to`'s splits; null when none are saved. */
  splits: SplitSet | null;
}

/** What has been chosen, by bill or paycheck id. */
export type WrapUpChoices = Record<
  string,
  | { choice: 'paid' | 'move' | 'drop' }
  | { choice: 'received'; receivedCents: Cents; receivedDate: string }
>;

export interface PreviewLine {
  name: string;
  date: string;
  cents: Cents;
  /** Brought over from the month being wrapped up. */
  moved: boolean;
}

const byDate = (a: PreviewLine, b: PreviewLine) =>
  a.date.localeCompare(b.date) || a.name.localeCompare(b.name);

/** An item moves unless something else was chosen for it. */
const moves = (choices: WrapUpChoices, itemId: string) =>
  (choices[itemId]?.choice ?? 'move') === 'move';

/** The paychecks that move, each on a date its job has no other, as they will be saved. */
function movedPaychecks(data: StartMonthData, choices: WrapUpChoices): PreviewLine[] {
  const taken = data.nextPaychecks.map((p) => ({ name: p.scheduleName, date: p.expectedDate }));
  return [...data.paychecks]
    .sort((a, b) => a.expectedDate.localeCompare(b.expectedDate))
    .filter((p) => moves(choices, p.id))
    .map((p) => {
      const name = p.scheduleName;
      const date = movedPaycheckDate(
        data.to,
        taken.filter((t) => t.name === name).map((t) => t.date),
      );
      taken.push({ name, date });
      return { name, date, cents: p.expectedCents, moved: true };
    });
}

/** Spec §5.11 step 3: what the new month will hold, with what the choices bring into it. */
export function startPreview(
  data: StartMonthData,
  choices: WrapUpChoices,
): { bills: PreviewLine[]; billsCents: Cents; paychecks: PreviewLine[]; paychecksCents: Cents } {
  const bills = [
    ...data.bills
      // One that came to $0 stays behind: nothing is owed.
      .filter((b) => moves(choices, b.id) && b.amountCents !== 0)
      .map((b) => ({
        name: b.name,
        date: movedBillDate(data.to),
        cents: b.amountCents,
        moved: true,
      })),
    ...data.nextBills.map((b) => ({
      name: b.name,
      date: b.dueDate,
      cents: b.amountCents,
      moved: false,
    })),
  ].sort(byDate);
  const paychecks = [
    ...movedPaychecks(data, choices),
    ...data.nextPaychecks.map((p) => ({
      name: p.scheduleName,
      date: p.expectedDate,
      cents: p.expectedCents,
      moved: false,
    })),
  ].sort(byDate);
  return {
    bills,
    billsCents: sumCents(bills.map((b) => b.cents)),
    paychecks,
    paychecksCents: sumCents(paychecks.map((p) => p.cents)),
  };
}

/** What Start sends: the choices made. The server moves whatever has none. */
export function wrapUpInput(data: StartMonthData, choices: WrapUpChoices): StartMonthInput {
  return {
    from: data.from,
    bills: data.bills.flatMap((bill) => {
      const made = choices[bill.id];
      if (made === undefined || made.choice === 'received') return [];
      return [{ id: bill.id, choice: made.choice }];
    }),
    paychecks: data.paychecks.flatMap((pay): StartMonthInput['paychecks'] => {
      const made = choices[pay.id];
      if (made === undefined || made.choice === 'paid') return [];
      if (made.choice === 'received') return [{ id: pay.id, ...made }];
      return [{ id: pay.id, choice: made.choice }];
    }),
  };
}
