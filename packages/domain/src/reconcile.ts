import { addCents, formatMoney, subCents, sumCents, type Cents } from './money';

export interface BankAccountRef {
  id: string;
  type: 'checking' | 'savings' | 'cash';
  isPrimaryChecking: boolean;
}

/** Everything recorded that moves money in or out of a bank account. `recordedAt` is ISO. */
export interface BankRecords {
  /** Oldest first. */
  accounts: readonly BankAccountRef[];
  paidBills: readonly { amountCents: Cents; recordedAt: string }[];
  paidCards: readonly { amountCents: Cents; recordedAt: string }[];
  paychecks: readonly {
    accountId: string | null;
    amountCents: Cents;
    date: string;
    /** Null for a paycheck marked before this was kept. */
    recordedAt: string | null;
  }[];
  otherIncome: readonly {
    accountId: string | null;
    amountCents: Cents;
    date: string;
    recordedAt: string;
  }[];
  moves: readonly { bucket: 'checking' | 'savings'; amountCents: Cents; recordedAt: string }[];
}

export interface BankFlow {
  accountId: string;
  /** In is positive, out is negative. */
  amountCents: Cents;
  /** "YYYY-MM-DD"; null for a flow that only has the moment it was recorded. */
  date: string | null;
  recordedAt: string;
}

/**
 * Spec §5.8: which account each recorded flow moves. Bills, card payments and checking money moves
 * use the primary checking account, savings money moves the oldest savings account, and paychecks
 * and one-time income their own account, or primary checking when they name none.
 */
export function bankFlows(records: BankRecords): BankFlow[] {
  const primary = records.accounts.find((a) => a.isPrimaryChecking)?.id;
  const savings = records.accounts.find((a) => a.type === 'savings')?.id;
  const flow = (
    accountId: string | undefined,
    amountCents: Cents,
    date: string | null,
    recordedAt: string,
  ): BankFlow[] => (accountId === undefined ? [] : [{ accountId, amountCents, date, recordedAt }]);
  return [
    ...[...records.paidBills, ...records.paidCards].flatMap((paid) =>
      flow(primary, subCents(0, paid.amountCents), null, paid.recordedAt),
    ),
    // An unknown time sorts before every real one: such a paycheck counts from a later day only.
    ...[...records.paychecks, ...records.otherIncome].flatMap((entry) =>
      flow(entry.accountId ?? primary, entry.amountCents, entry.date, entry.recordedAt ?? ''),
    ),
    ...records.moves.flatMap((move) =>
      flow(move.bucket === 'checking' ? primary : savings, move.amountCents, null, move.recordedAt),
    ),
  ];
}

/**
 * Spec §5.8: what has gone in or out of an account since its balance was entered. A dated entry is
 * since it on a later day, or the same day but saved after it; a payment or money move has only
 * the moment it was recorded. Nothing dated after `today` has happened yet.
 */
export function flowsSinceCents(
  flows: readonly BankFlow[],
  accountId: string,
  snapshot: { date: string; recordedAt: string },
  today: string,
): Cents {
  const isSince = ({ date, recordedAt }: BankFlow) => {
    const savedAfter = recordedAt > snapshot.recordedAt;
    if (date === null) return savedAfter;
    if (date > today) return false;
    return date > snapshot.date || (date === snapshot.date && savedAfter);
  };
  return sumCents(
    flows.filter((f) => f.accountId === accountId && isSince(f)).map((f) => f.amountCents),
  );
}

/** The expected balance, and how far the entered one is from it. */
export function reconcile(input: { lastCents: Cents; sinceCents: Cents; enteredCents: Cents }): {
  expectedCents: Cents;
  gapCents: Cents;
} {
  const expectedCents = addCents(input.lastCents, input.sinceCents);
  return { expectedCents, gapCents: subCents(input.enteredCents, expectedCents) };
}

/**
 * What the gap can be logged as; null when it can only be accepted. Extra money can be income into
 * any account. Missing money can be a bill only on primary checking, which bills come out of.
 */
export function gapChoice(gapCents: Cents, isPrimaryChecking: boolean): 'bill' | 'income' | null {
  if (gapCents > 0) return 'income';
  return gapCents < 0 && isPrimaryChecking ? 'bill' : null;
}

export function gapText(accountName: string, gapCents: Cents): string {
  const missing = gapCents < 0;
  const size = formatMoney(missing ? subCents(0, gapCents) : gapCents);
  return `${accountName} has ${size} ${missing ? 'less' : 'more'} than what you logged explains.`;
}

/** The name of the one-time bill or the source of the income that a gap is logged as. */
export function gapEntryName(accountName: string): string {
  return `Balance difference · ${accountName}`;
}
