import { Temporal } from 'temporal-polyfill';
import type { BillKind } from './billsPage';
import { cardDueDate, DEFAULT_STATEMENT_DAY } from './creditCards';
import { addMonths, formatMonthDay, formatShortDate, type YearMonth } from './dates';
import { monthName } from './firstMonth';
import { checkingForecast, type Forecast, type ForecastData } from './forecast';
import { incomeMonth, type IncomeData } from './incomePage';
import { formatMoney, type Cents } from './money';
import { defaultMoveCents } from './moneyMoves';
import { ordinal } from './recurringBills';
import { BUCKETS } from './splits';

/** Spec §5.13: how far ahead "This week" looks, and the cushion warning. */
export const DAYS_AHEAD = 7;
const CUSHION_DAYS = 14;
/** A statement is missing this many days after it usually arrives. */
const STATEMENT_GRACE_DAYS = 3;
const STALE_AFTER_DAYS = 7;

/** What "This week" works from (spec §5.13). */
export interface HouseholdWeek {
  /** Unpaid bills; `id` is null in the preview of a month not started. */
  bills: {
    id: string | null;
    name: string;
    dueDate: string;
    amountCents: Cents;
    kind: BillKind;
    autopay: boolean;
  }[];
  /** Card statements not paid yet. */
  cardPayments: {
    cardId: string;
    ym: YearMonth;
    name: string;
    dueDate: string;
    plannedCents: Cents;
    statementCents: Cents;
  }[];
  /** The cards in use, with the recent months that have a statement. */
  cards: {
    cardId: string;
    name: string;
    statementDay: number | null;
    enteredYms: YearMonth[];
  }[];
  /** Last month, while it is still open: a statement can be missing from it too. */
  openLastMonth: YearMonth | null;
  /** The closed months, in which nothing can be marked or entered. */
  closedYms: YearMonth[];
  /** Paychecks not received; `id` is null in the preview of a month not started. */
  paychecks: { id: string | null; name: string; expectedDate: string; expectedCents: Cents }[];
  /** This month's investment income, for the money moves and the open option trades. */
  income: IncomeData;
  /** The bank accounts and the day each balance is as of. */
  balances: { name: string; type: 'checking' | 'savings' | 'cash'; balanceDate: string | null }[];
  /** Null when there is no forecast to warn from. */
  forecast: ForecastData | null;
}

export type DuePage = 'bills' | 'accounts' | 'investment-income' | 'weekly-allocation';

export type DueAction =
  | { type: 'pay-bill'; id: string }
  | { type: 'pay-card'; cardId: string; ym: YearMonth; paidCents: Cents }
  /** `receivedDate` is what the form starts at. */
  | { type: 'receive'; id: string; expectedCents: Cents; receivedDate: string }
  | { type: 'open'; to: DuePage }
  | { type: 'enter-balance'; to: DuePage };

export interface DueItem {
  key: string;
  kind: 'bill' | 'card' | 'statement' | 'paycheck' | 'moves' | 'option' | 'cushion' | 'balances';
  /** The day it is about; null for something missing, which has none. */
  date: string | null;
  overdue: boolean;
  title: string;
  detail: string;
  amountCents: Cents | null;
  /** False for a heads-up, which asks nothing of the user. */
  needsYou: boolean;
  action: DueAction | null;
}

const addDays = (date: string, days: number): string =>
  Temporal.PlainDate.from(date).add({ days }).toString();

function billItems({ bills }: HouseholdWeek, today: string, until: string): DueItem[] {
  return bills
    .filter((b) => b.dueDate <= until)
    .map((b) => {
      const overdue = b.dueDate < today;
      const needsYou = overdue || !b.autopay;
      const kind = b.kind === 'recurring' ? 'Recurring bill' : 'One-time bill';
      const mark: DueAction =
        b.id === null ? { type: 'open', to: 'bills' } : { type: 'pay-bill', id: b.id };
      const upcoming = b.autopay ? 'Autopay · just a heads-up' : `${kind} · you pay this one`;
      return {
        key: `bill-${b.id ?? `${b.name}-${b.dueDate}`}`,
        kind: 'bill',
        date: b.dueDate,
        overdue,
        title: b.name,
        detail: overdue ? `${kind} · was due ${formatMonthDay(b.dueDate)}` : upcoming,
        amountCents: b.amountCents,
        needsYou,
        action: needsYou ? mark : null,
      };
    });
}

function cardItems(
  { cardPayments, closedYms }: HouseholdWeek,
  today: string,
  until: string,
): DueItem[] {
  return cardPayments
    .filter((c) => c.plannedCents > 0 && c.dueDate <= until)
    .map((c) => {
      const overdue = c.dueDate < today;
      const share = c.plannedCents < c.statementCents ? 'part of the balance' : 'in full';
      return {
        key: `card-${c.cardId}-${c.ym}`,
        kind: 'card',
        date: c.dueDate,
        overdue,
        title: `${c.name} payment`,
        detail: overdue ? `Was due ${formatMonthDay(c.dueDate)}` : `Paying ${share} from checking`,
        amountCents: c.plannedCents,
        needsYou: true,
        // A closed month is read-only: the money is still owed, but can't be marked there.
        action: closedYms.includes(c.ym)
          ? { type: 'open', to: 'bills' }
          : { type: 'pay-card', cardId: c.cardId, ym: c.ym, paidCents: c.plannedCents },
      };
    });
}

/**
 * Spec §5.10, §5.13: a card is missing a statement 3 days after it usually arrives. This month's
 * is asked about once that day has come; before then, last month's, if that month is still open.
 */
function statementItems(
  { cards, openLastMonth, closedYms }: HouseholdWeek,
  today: string,
): DueItem[] {
  const ym = today.slice(0, 7);
  const lastYm = addMonths(ym, -1);
  return cards.flatMap((card) => {
    const flagged = (month: YearMonth) =>
      addDays(cardDueDate(month, card.statementDay ?? DEFAULT_STATEMENT_DAY), STATEMENT_GRACE_DAYS);
    let month: YearMonth;
    if (flagged(ym) <= today) month = ym;
    else if (openLastMonth === lastYm && flagged(lastYm) <= today) month = lastYm;
    else return [];
    if (card.enteredYms.includes(month) || closedYms.includes(month)) return [];
    const by = ordinal(Number(flagged(month).slice(8)));
    return [
      {
        key: `statement-${card.cardId}-${month}`,
        kind: 'statement' as const,
        date: null,
        overdue: true,
        title: `${card.name} statement`,
        detail:
          month === ym
            ? `Usually arrives by the ${by} · no balance entered`
            : `No ${monthName(month)} balance entered · switch to ${monthName(month)} on Bills`,
        amountCents: null,
        needsYou: true,
        action: { type: 'enter-balance' as const, to: 'bills' as const },
      },
    ];
  });
}

function paycheckItems({ paychecks }: HouseholdWeek, today: string, until: string): DueItem[] {
  return paychecks
    .filter((p) => p.expectedDate <= until)
    .map((p) => {
      const overdue = p.expectedDate < today;
      return {
        key: `paycheck-${p.id ?? `${p.name}-${p.expectedDate}`}`,
        kind: 'paycheck',
        date: p.expectedDate,
        overdue,
        title: `Paycheck · ${p.name}`,
        detail: overdue
          ? `Expected ${formatMonthDay(p.expectedDate)} · not marked received`
          : 'Expected · mark it when it lands',
        amountCents: p.expectedCents,
        needsYou: true,
        action:
          p.id === null
            ? { type: 'open', to: 'bills' }
            : {
                type: 'receive',
                id: p.id,
                expectedCents: p.expectedCents,
                // A date still to come would leave the money out of today's balance.
                receivedDate: overdue ? p.expectedDate : today,
              },
      };
    });
}

/** This week's money moves, while any bucket still has money to move. */
function moveItems({ income }: HouseholdWeek, today: string): DueItem[] {
  if (income.status !== 'open') return [];
  const { moves, currentWeek } = incomeMonth(income);
  if (moves === undefined || currentWeek === null) return [];
  const { buckets, totals, doneCount } = moves.weeks[currentWeek];
  if (!BUCKETS.some((b) => !buckets[b].done && buckets[b].availableCents > 0)) return [];
  return [
    {
      key: 'moves',
      kind: 'moves',
      date: today,
      overdue: false,
      title: `Week ${currentWeek} money moves`,
      detail: `${doneCount} of ${BUCKETS.length} done`,
      // What is left, as the sidebar card says it.
      amountCents: defaultMoveCents(totals.carryOutCents),
      needsYou: true,
      action: { type: 'open', to: 'weekly-allocation' },
    },
  ];
}

function optionItems({ income }: HouseholdWeek, today: string, until: string): DueItem[] {
  return income.trades
    .filter((t) => t.status === 'open' && t.expiration <= until)
    .map((t) => {
      const overdue = t.expiration < today;
      const strike = `${formatMoney(t.strikeCents)} strike`;
      return {
        key: `option-${t.id}`,
        kind: 'option',
        date: t.expiration,
        overdue,
        title: `${t.ticker} ${t.kind} expires`,
        detail: overdue
          ? `${strike} · expired ${formatMonthDay(t.expiration)}, still open`
          : strike,
        amountCents: null,
        needsYou: true,
        action: { type: 'open', to: 'investment-income' },
      };
    });
}

/** The first day within 2 weeks that the forecast has checking under the cushion. */
function cushionItems({ forecast }: HouseholdWeek, today: string): DueItem[] {
  if (forecast === null || forecast.balanceCents === null) return [];
  const until = addDays(today, CUSHION_DAYS);
  const { rows } = checkingForecast(forecast) as Forecast;
  const points = [{ date: today, balanceCents: forecast.balanceCents }, ...rows];
  const low = points.find((p) => p.date <= until && p.balanceCents < forecast.cushionCents);
  if (low === undefined) return [];
  const when = low.date === today ? 'today' : `on ${formatShortDate(low.date)}`;
  return [
    {
      key: 'cushion',
      kind: 'cushion',
      date: low.date,
      overdue: false,
      title: 'Checking below your cushion',
      detail: `${formatMoney(low.balanceCents)} ${when}`,
      amountCents: null,
      needsYou: true,
      action: { type: 'open', to: 'accounts' },
    },
  ];
}

function balanceItems({ balances }: HouseholdWeek, today: string): DueItem[] {
  const oldest = addDays(today, -STALE_AFTER_DAYS);
  const stale = balances.filter(
    (a) => a.type !== 'cash' && (a.balanceDate === null || a.balanceDate < oldest),
  );
  if (stale.length === 0) return [];
  const names = new Intl.ListFormat('en-US').format(stale.map((a) => a.name));
  return [
    {
      key: 'balances',
      kind: 'balances',
      date: null,
      overdue: false,
      title: 'Balances out of date',
      detail: `${names} · more than ${STALE_AFTER_DAYS} days old`,
      amountCents: null,
      needsYou: true,
      action: { type: 'enter-balance', to: 'accounts' },
    },
  ];
}

/** Overdue first, then by day, then what is only missing information. */
const group = (item: DueItem): number => {
  if (item.date === null) return 2;
  return item.overdue ? 0 : 1;
};

/** Spec §5.13: everything due in the next 7 days, and what is overdue or missing. */
export function dueSoon(household: HouseholdWeek, today: string): DueItem[] {
  const until = addDays(today, DAYS_AHEAD);
  // On one day, in this order: the sort below is stable.
  return [
    ...paycheckItems(household, today, until),
    ...billItems(household, today, until),
    ...cardItems(household, today, until),
    ...moveItems(household, today),
    ...optionItems(household, today, until),
    ...cushionItems(household, today),
    ...statementItems(household, today),
    ...balanceItems(household, today),
  ].sort((a, b) => group(a) - group(b) || (a.date ?? '').localeCompare(b.date ?? ''));
}

/** "Today", "Overdue", "Fri 20", "Dec 1" in another month, or "" for something with no day. */
export function dueWhenText(item: DueItem, today: string): string {
  if (item.overdue) return 'Overdue';
  if (item.date === null) return '';
  if (item.date === today) return 'Today';
  if (item.date.slice(0, 7) !== today.slice(0, 7)) return formatMonthDay(item.date);
  return `${formatShortDate(item.date).slice(0, 3)} ${Number(item.date.slice(8))}`;
}

const needingYou = (items: readonly DueItem[]): number => items.filter((i) => i.needsYou).length;

/** "Wed, Nov 18 – Wed, Nov 25 · 6 things need you" */
export function weekSummaryText(items: readonly DueItem[], today: string): string {
  const dates = `${formatShortDate(today)} – ${formatShortDate(addDays(today, DAYS_AHEAD))}`;
  const count = needingYou(items);
  if (count === 0) return dates;
  return `${dates} · ${count} ${count === 1 ? 'thing needs' : 'things need'} you`;
}

/** "6 need you": the phone Home's count beside This week; "" when nothing does. */
export function needYouText(items: readonly DueItem[]): string {
  const count = needingYou(items);
  if (count === 0) return '';
  return `${count} ${count === 1 ? 'needs' : 'need'} you`;
}
