import { z } from 'zod';
import { formatShortDate, monthOfDate, weekOfMonth } from './dates';
import { monthLabel } from './firstMonth';

export type QuickAddType =
  'bill' | 'income' | 'paycheck' | 'dividend' | 'options' | 'card' | 'account' | 'trade';

export type QuickAddRoute = 'bills' | 'paychecks' | 'investment-income' | 'accounts';

/** The Investment income tab an entry is on. */
export type QuickAddSection = 'options' | 'weekly' | 'monthly' | 'quarterly';

const SECTION_NAMES: Record<QuickAddSection, string> = {
  options: 'Options',
  weekly: 'Weekly & daily',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
};

export interface QuickAddTypeInfo {
  id: QuickAddType;
  label: string;
  /** One line under the label in the list. */
  hint: string;
  heading: string;
  help: string;
}

/** Spec §5.14: every type, in the order of design/QuickAdd.png. */
export const QUICK_ADD_TYPES: readonly QuickAddTypeInfo[] = [
  {
    id: 'bill',
    label: 'Bill',
    hint: 'One-time bill or expense',
    heading: 'Add a bill',
    help: 'For one-time bills. Monthly ones belong on Recurring bills.',
  },
  {
    id: 'income',
    label: 'Other income',
    hint: 'Side work, refund, sale, gift',
    heading: 'Add other income',
    help: 'Money that isn’t a scheduled paycheck.',
  },
  {
    id: 'paycheck',
    label: 'Paycheck received',
    hint: 'Mark an expected paycheck',
    heading: 'Mark a paycheck received',
    help: 'The amount that landed replaces the expected one.',
  },
  {
    id: 'dividend',
    label: 'Dividend',
    hint: 'Daily, weekly, monthly or quarterly payer',
    heading: 'Add a dividend',
    help: 'One payment from a ticker you hold.',
  },
  {
    id: 'options',
    label: 'Options premium',
    hint: 'A trade you opened',
    heading: 'Log an options trade',
    help: 'The premium counts in the week you opened it.',
  },
  {
    id: 'card',
    label: 'Card balance',
    hint: 'This month’s statement',
    heading: 'Enter a card balance',
    help: 'What you plan to pay counts toward this month’s bills.',
  },
  {
    id: 'account',
    label: 'Account balance',
    hint: 'Checking or savings update',
    heading: 'Update a balance',
    help: 'What the bank app shows now.',
  },
  {
    id: 'trade',
    label: 'Buy or sell shares',
    hint: 'Brokerage holdings',
    heading: 'Record a buy or sell',
    help: 'Changes the shares and the brokerage cash.',
  },
];

const BILLS = { route: 'bills', name: 'Bills & cash flow' } as const;
const PAYCHECKS = { route: 'paychecks', name: 'Paychecks & income' } as const;

const INVESTMENTS = { route: 'investment-income', name: 'Investment income' } as const;
const ACCOUNTS = { route: 'accounts', name: 'Accounts' } as const;

export const QUICK_ADD_PAGES: Record<QuickAddType, { route: QuickAddRoute; name: string }> = {
  bill: BILLS,
  income: PAYCHECKS,
  paycheck: PAYCHECKS,
  dividend: INVESTMENTS,
  options: INVESTMENTS,
  card: BILLS,
  account: ACCOUNTS,
  trade: ACCOUNTS,
};

/** The month an entry lands in: its week's, but a card statement keeps to the calendar month. */
export function quickAddMonth(type: QuickAddType, date: string): string {
  return type === 'card' ? date.slice(0, 7) : monthOfDate(date);
}

/** Spec §5.14: the page, week and month a saved entry landed in. `date` is "YYYY-MM-DD". */
export function quickAddLandedText(type: QuickAddType, name: string, date: string): string {
  const ym = quickAddMonth(type, date);
  const when = `week ${weekOfMonth(ym, date)} of ${monthLabel(ym)}`;
  return `Saved ${name} to ${QUICK_ADD_PAGES[type].name}, ${when}.`;
}

/**
 * Where an entry will go, while its form is filled; null until the date is a real one. `detail`
 * is its category or tab.
 */
export function quickAddPreviewText(
  type: QuickAddType,
  date: string,
  detail?: string,
): string | null {
  if (!z.iso.date().safeParse(date).success) return null;
  const when = `Week ${weekOfMonth(quickAddMonth(type, date), date)} (${formatShortDate(date)})`;
  const where = [QUICK_ADD_PAGES[type].name, when, detail].filter(Boolean).join(' · ');
  return `Goes to ${where}`;
}

/** The name of an Investment income tab, as a preview ends with it. */
export function quickAddSectionName(section: QuickAddSection): string {
  return SECTION_NAMES[section];
}

/** The second line of an entry in the "Just added" list. */
export function quickAddDetail(
  type: QuickAddType,
  date: string,
  section?: QuickAddSection,
): string {
  const tab = section === undefined ? undefined : SECTION_NAMES[section];
  return [QUICK_ADD_PAGES[type].name, tab, formatShortDate(date)].filter(Boolean).join(' · ');
}

/**
 * The paychecks Quick Add can mark: stored ones in open months that are not received yet, oldest
 * first. It is given the months around today, since pay can land early or late.
 */
export function paychecksWaiting<
  P extends { id: string | null; expectedDate: string; receivedCents: number | null },
>(months: readonly { status: string; paychecks: readonly P[] }[]): (P & { id: string })[] {
  return (
    months
      .filter((month) => month.status === 'open')
      .flatMap((month) => month.paychecks)
      .filter((pay): pay is P & { id: string } => pay.id !== null && pay.receivedCents === null)
      // "YYYY-MM-DD" strings sort in calendar order.
      .sort((a, b) => a.expectedDate.localeCompare(b.expectedDate))
  );
}
