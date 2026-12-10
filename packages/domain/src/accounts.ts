import { z } from 'zod';
import { formatShortDate, monthStart, type YearMonth } from './dates';
import { formatMoney, type Cents } from './money';
import { NAME_MAX_LENGTH, tooLongMessage } from './textLimits';

export type SetupAccountType = 'checking' | 'savings' | 'cash';

/** Spec §3 step 2: the account types offered in setup (brokerage comes with the investments step). */
export const SETUP_ACCOUNT_TYPES: readonly SetupAccountType[] = ['checking', 'savings', 'cash'];

export interface AccountDraft {
  name: string;
  type: SetupAccountType;
  /** The typed balance, e.g. "1,234.56". Empty means not entered. */
  balanceText: string;
  /** F-01: the day the balance is as of, and today; both "YYYY-MM-DD". */
  asOf?: string;
  today?: string;
}

/** "1,234.56", "$900", "-14.80" → cents; undefined when it is not a dollar amount. */
export function parseDollars(text: string): Cents | undefined {
  const match = /^(-|−)?\$?(\d[\d,]*)?(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (match === null) return undefined;
  const [, sign, whole, fraction] = match;
  if (whole === undefined && fraction === undefined) return undefined;
  const dollars = Number.parseInt((whole ?? '0').replaceAll(',', ''), 10);
  const cents = Number.parseInt((fraction ?? '0').padEnd(2, '0'), 10);
  const total = dollars * 100 + cents;
  return sign === undefined ? total : 0 - total;
}

/** Cents → the text of an input box: 100000 → "1000.00", −1480 → "-14.80". */
export function dollarText(valueCents: Cents): string {
  const negative = valueCents < 0;
  const digits = (negative ? String(valueCents).slice(1) : String(valueCents)).padStart(3, '0');
  return `${negative ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** Spec §3 step 2: every account has a name and a balance. */
export function accountDraftError(draft: AccountDraft): string | undefined {
  if (draft.name.trim() === '') return 'Give the account a name.';
  if (parseDollars(draft.balanceText) === undefined) {
    if (draft.asOf === undefined || draft.asOf === draft.today) return 'Enter the balance today.';
    // A cleared or unreadable day has no name to give; its own message comes after.
    if (!z.iso.date().safeParse(draft.asOf).success) return 'Enter the balance.';
    return `Enter the balance on ${formatShortDate(draft.asOf)}.`;
  }
  return undefined;
}

/** F-01: the first day a setup balance may be dated: the first month's first day (ADR 0018). */
export function earliestSetupBalanceDate(firstMonth: YearMonth): string {
  return monthStart(firstMonth);
}

/** F-01: what is wrong with a setup balance's "as of" day, if anything. */
export function setupBalanceDateError(
  date: string,
  today: string,
  firstMonth: YearMonth,
): string | undefined {
  return balanceDayError(date, setupBalanceDays(firstMonth, today));
}

/**
 * F-01: the days a setup balance may be dated: from the first month's first day, but never later
 * than today, so a household starting next month can still enter today's balance.
 */
export function setupBalanceDays(
  firstMonth: YearMonth,
  today: string,
): { today: string; earliest: string } {
  const start = earliestSetupBalanceDate(firstMonth);
  // "YYYY-MM-DD" strings sort in calendar order.
  return { today, earliest: start < today ? start : today };
}

/** F-01: what is wrong with a balance's day, given the days allowed. */
export function balanceDayError(
  date: string,
  days: { today: string; earliest: string },
): string | undefined {
  if (!z.iso.date().safeParse(date).success) return 'Pick the day of the balance.';
  if (date < days.earliest) {
    return days.earliest === days.today
      ? 'Use today’s balance: earlier days come before your first month.'
      : `Pick ${formatShortDate(days.earliest)} or later: your first month starts then.`;
  }
  return balanceDateError(date, days.today, null);
}

/** Spec §3 step 2: at least one account is required. */
export function setupAccountsError(accountCount: number): string | undefined {
  return accountCount < 1 ? 'Add at least one account.' : undefined;
}

/** $1,000,000,000: far above any real balance, and totals stay exact. */
export const MAX_BALANCE_CENTS = 100_000_000_000;

export interface BalanceDraft {
  accountId: string;
  balanceText: string;
  /** "YYYY-MM-DD" from the date box; empty when not picked. */
  date: string;
}

/** What is wrong with the day a balance is for. Older than the latest one would change nothing. */
export function balanceDateError(
  date: string,
  today: string,
  lastDate: string | null,
): string | undefined {
  // "YYYY-MM-DD" strings sort in calendar order.
  if (date > today) return 'That day hasn’t come yet.';
  if (lastDate !== null && date < lastDate) {
    return `Pick ${formatShortDate(lastDate)} or later: a newer balance is already entered.`;
  }
  return undefined;
}

/** What is wrong with the "Update a balance" form, if anything. */
export function balanceDraftError(
  draft: BalanceDraft,
  today: string,
  lastDate: string | null,
): string | undefined {
  if (draft.accountId === '') return 'Pick an account.';
  const balanceCents = parseDollars(draft.balanceText);
  if (balanceCents === undefined) return 'Enter the balance.';
  if (balanceCents > MAX_BALANCE_CENTS || balanceCents < -MAX_BALANCE_CENTS) {
    return 'Enter a balance of $1,000,000,000 or less.';
  }
  if (!z.iso.date().safeParse(draft.date).success) return 'Pick the date of the balance.';
  return balanceDateError(draft.date, today, lastDate);
}

/** "Last entered Sun, Nov 15: $1,246.92". */
export function lastBalanceText(balanceCents: Cents | null, date: string | null): string {
  if (balanceCents === null || date === null) return 'No balance entered yet.';
  return `Last entered ${formatShortDate(date)}: ${formatMoney(balanceCents)}`;
}

export const updateBalanceInput = z.object({
  accountId: z.uuid(),
  date: z.iso.date(),
  balanceCents: z.number().int().min(-MAX_BALANCE_CENTS).max(MAX_BALANCE_CENTS),
  /** Also logs the gap the user was shown; a missing amount needs a category for its bill. */
  log: z.object({ gapCents: z.number().int(), categoryId: z.uuid().optional() }).optional(),
});

export const addAccountInput = z.object({
  name: z.string().trim().min(1).max(NAME_MAX_LENGTH, tooLongMessage(NAME_MAX_LENGTH)),
  type: z.enum(['checking', 'savings', 'cash']),
  balanceCents: z.number().int(),
  /** F-01: the day the balance is as of; omitted means today. */
  asOf: z.iso.date().optional(),
});
export const removeAccountInput = z.object({ id: z.uuid() });
export const setCushionInput = z.object({ cushionCents: z.number().int().min(0) });
