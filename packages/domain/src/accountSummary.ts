import type { Cents } from './money';

export interface AccountSummaryInput {
  accounts: readonly { type: 'checking' | 'savings' | 'cash'; balanceCents: Cents | null }[];
  holdingsCents: Cents;
  brokerageCashCents: Cents;
  /** Active cards, with this month's statement or null when none is entered. */
  cards: readonly {
    nickname: string;
    statement: { statementCents: Cents; paidCents: Cents | null } | null;
  }[];
}

export interface AccountSummary {
  checkingCents: Cents;
  savingsCents: Cents;
  /** Null with no cash account: there is no tile for it then. */
  cashCents: Cents | null;
  brokerageCents: Cents;
  owedCents: Cents;
  statementCount: number;
  missingCards: string[];
  netCents: Cents;
}

export function accountSummary(_input: AccountSummaryInput): AccountSummary {
  throw new Error('not implemented');
}

/** "3 statements · Gas card not entered". */
export function owedNote(_statementCount: number, _missingCards: readonly string[]): string {
  throw new Error('not implemented');
}

/** "Updated Sun, Nov 15 · 3 days ago". */
export function updatedText(_date: string | null, _today: string): string {
  throw new Error('not implemented');
}
