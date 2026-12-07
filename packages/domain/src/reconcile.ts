import type { Cents } from './money';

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

export function bankFlows(_records: BankRecords): BankFlow[] {
  throw new Error('not implemented');
}

export function flowsSinceCents(
  _flows: readonly BankFlow[],
  _accountId: string,
  _snapshot: { date: string; recordedAt: string },
  _today: string,
): Cents {
  throw new Error('not implemented');
}

export function reconcile(_input: { lastCents: Cents; sinceCents: Cents; enteredCents: Cents }): {
  expectedCents: Cents;
  gapCents: Cents;
} {
  throw new Error('not implemented');
}

/** What the gap can be logged as; null when it can only be accepted. */
export function gapChoice(_gapCents: Cents, _isPrimaryChecking: boolean): 'bill' | 'income' | null {
  throw new Error('not implemented');
}

export function gapText(_accountName: string, _gapCents: Cents): string {
  throw new Error('not implemented');
}

/** The name of the one-time bill or the source of the income that a gap is logged as. */
export function gapEntryName(_accountName: string): string {
  throw new Error('not implemented');
}
