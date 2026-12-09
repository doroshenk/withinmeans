import type { DashboardData, DashboardMonth } from './dashboard';
import { formatMonthDay, formatShortDate, monthOfDate, shiftDays } from './dates';
import { DAYS_AHEAD, type HouseholdWeek } from './dueSoon';
import { monthName } from './firstMonth';
import { SETUP_STEPS, stepStatus, type SetupProgress } from './setupWizard';

export type FirstMonthItemId = 'setup' | 'paycheck' | 'income' | 'cards' | 'holdings';

export interface FirstMonthItem {
  id: FirstMonthItemId;
  title: string;
  detail: string;
  done: boolean;
  linkLabel: string;
  to: 'setup' | 'paychecks' | 'investment-income' | 'bills' | 'accounts';
}

export interface FirstMonthChecklist {
  /** "1 of 5 done" */
  doneText: string;
  items: FirstMonthItem[];
}

type Week = Pick<HouseholdWeek, 'cards' | 'paychecks' | 'closedYms' | 'openLastMonth' | 'income'>;

const INVESTMENTS_STEP = 7;
const REVIEW_STEP = SETUP_STEPS.length;

const started = (data: DashboardData): DashboardMonth[] =>
  data.months.filter((month) => month.status !== 'not-started');

/** A month wrapped up, or last month still waiting to be: the household has been here before. */
export const hasHistory = (week: Pick<Week, 'closedYms' | 'openLastMonth'>): boolean =>
  week.closedYms.length > 0 || week.openLastMonth !== null;

/** No month has been wrapped up yet, and at most one has been started. */
function inFirstMonth(data: DashboardData, week: Week): boolean {
  const months = started(data);
  return (
    data.year === Number(monthOfDate(data.today).slice(0, 4)) &&
    months.length <= 1 &&
    months.every((month) => month.status === 'open') &&
    !hasHistory(week)
  );
}

/** The one month a new household has started; null once it has a history. */
export function onlyMonth(data: DashboardData, week: Week): DashboardMonth | null {
  return inFirstMonth(data, week) ? (started(data)[0] ?? null) : null;
}

function setupItem(progress: SetupProgress): FirstMonthItem {
  const done = stepStatus(progress, REVIEW_STEP) === 'done';
  return {
    id: 'setup',
    title: 'Finish setup',
    detail: done
      ? 'Done — accounts, bills, paychecks, categories and splits'
      : 'Pick up where you left off',
    done,
    linkLabel: done ? 'Review →' : 'Finish →',
    to: 'setup',
  };
}

function paycheckItem(data: DashboardData, week: Week): FirstMonthItem {
  const done = data.months.some((m) => m.paychecks.some((p) => p.receivedCents !== null));
  const [next] = week.paychecks.map((p) => p.expectedDate).sort();
  return {
    id: 'paycheck',
    title:
      done || next === undefined
        ? 'Mark your first paycheck received'
        : `Mark your ${formatMonthDay(next)} paycheck received`,
    detail: 'Paychecks show as expected until you confirm the real amount',
    done,
    linkLabel: 'Paychecks →',
    to: 'paychecks',
  };
}

const hasInvestmentIncome = (data: DashboardData) =>
  data.trades.length > 0 || data.payments.length > 0;

/** Only for a household with cards. */
function cardItems({ cards }: Week): FirstMonthItem[] {
  if (cards.length === 0) return [];
  const count = cards.length === 1 ? '1 card' : `${cards.length} cards`;
  return [
    {
      id: 'cards',
      title: 'Enter card statement balances',
      detail: `${count} set up · enter each balance when its statement arrives`,
      done: cards.some((card) => card.enteredYms.length > 0),
      linkLabel: 'Enter balances →',
      to: 'bills',
    },
  ];
}

/** Only for a household that skipped Investments in setup. */
function holdingItems(progress: SetupProgress, week: Week): FirstMonthItem[] {
  if (stepStatus(progress, INVESTMENTS_STEP) !== 'skipped') return [];
  return [
    {
      id: 'holdings',
      title: 'Add your holdings',
      detail: 'You skipped Investments in setup — reinvest suggestions need them',
      done: week.income.holdings.length > 0,
      linkLabel: 'Add holdings →',
      to: 'accounts',
    },
  ];
}

/** Spec §6.14: "Your first month", until it is over or everything on it is done. */
export function firstMonthChecklist(facts: {
  progress: SetupProgress;
  data: DashboardData;
  week: Week;
}): FirstMonthChecklist | null {
  const { progress, data, week } = facts;
  if (!inFirstMonth(data, week)) return null;
  const items: FirstMonthItem[] = [
    setupItem(progress),
    paycheckItem(data, week),
    {
      id: 'income',
      title: 'Log this week’s investment income',
      detail: 'Options premiums and any dividends',
      done: hasInvestmentIncome(data),
      linkLabel: 'Log income →',
      to: 'investment-income',
    },
    ...cardItems(week),
    ...holdingItems(progress, week),
  ];
  const done = items.filter((item) => item.done).length;
  if (done === items.length) return null;
  return { doneText: `${done} of ${items.length} done`, items };
}

/** Something has actually happened in a month, beyond what setup put there. */
const recorded = (month: DashboardMonth): boolean =>
  month.bills.some((bill) => bill.kind !== 'recurring' || bill.actualCents !== null) ||
  month.paychecks.some((p) => p.receivedCents !== null) ||
  month.otherIncome.length > 0 ||
  month.checkingMovedCents !== 0 ||
  month.cards.some((card) => card.plannedPaymentCents !== null);

/**
 * Spec §6.14: the dashboard's empty state, naming the month that is set up. Only for a new
 * household's first month, and only until anything has been recorded in it.
 */
export function nothingRecorded(data: DashboardData, week: Week): { month: string } | null {
  const month = onlyMonth(data, week);
  if (month === null || recorded(month) || hasInvestmentIncome(data)) return null;
  return { month: monthName(month.ym) };
}

/** Spec §6.14: the good news under "Nothing due this week". */
export function caughtUpText(today: string): string {
  const through = formatShortDate(shiftDays(today, DAYS_AHEAD));
  return `Nothing due, expected or waiting to be moved through ${through}.`;
}
