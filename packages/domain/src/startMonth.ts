import { z } from 'zod';
import type { BillKind } from './billsPage';
import type { Week, YearMonth } from './dates';
import type { Cents } from './money';
import type { MonthMoves } from './moneyMoves';
import type { BucketAmounts, SplitSet } from './splits';

/** A month the household has started. */
export interface StartedMonth {
  ym: YearMonth;
  status: 'open' | 'closed';
}

/** What "Start {to}" would do: wrap up `from` and open `to`. */
export interface MonthToStart {
  from: YearMonth;
  to: YearMonth;
}

const todo = (): never => {
  throw new Error('not implemented');
};

export function monthToStart(
  _months: readonly StartedMonth[],
  _today: string,
): MonthToStart | null {
  return todo();
}

export function movedBillDate(_to: YearMonth): string {
  return todo();
}

export function movedPaycheckDate(_to: YearMonth, _taken: readonly string[]): string {
  return todo();
}

export function wrapUpProgress(
  _items: readonly string[],
  _chosen: ReadonlySet<string>,
): { handled: number; total: number; pct: number } {
  return todo();
}

export function weeksNotMoved(_month: MonthMoves, _ym: YearMonth): Week[] {
  return todo();
}

export function extraPaydayNotes(
  _paychecks: readonly { scheduleName: string; frequency: string }[],
): string[] {
  return todo();
}

export const startMonthInput = z.object({
  from: z.string(),
  bills: z.array(z.object({ id: z.string(), choice: z.enum(['paid', 'move', 'drop']) })),
  paychecks: z.array(
    z.discriminatedUnion('choice', [
      z.object({
        id: z.string(),
        choice: z.literal('received'),
        receivedCents: z.number(),
        receivedDate: z.string(),
      }),
      z.object({ id: z.string(), choice: z.enum(['move', 'drop']) }),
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

export function startPreview(
  _data: StartMonthData,
  _choices: WrapUpChoices,
): { bills: PreviewLine[]; billsCents: Cents; paychecks: PreviewLine[]; paychecksCents: Cents } {
  return todo();
}

export function wrapUpInput(_data: StartMonthData, _choices: WrapUpChoices): StartMonthInput {
  return todo();
}
