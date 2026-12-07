import type { HouseholdContext } from '../context.js';
import type { Database } from '../db.js';

export interface BankBalance {
  id: string;
  name: string;
  type: 'checking' | 'savings' | 'cash';
  isPrimaryChecking: boolean;
  balanceCents: number | null;
  /** 'YYYY-MM-DD' of that balance. */
  balanceDate: string | null;
  /** What has been recorded in or out since that balance; null with no balance yet. */
  sinceCents: number | null;
}

export interface BalanceUpdate {
  accountId: string;
  /** 'YYYY-MM-DD' of the new balance. */
  date: string;
  balanceCents: number;
  /** 'YYYY-MM-DD' in the household's time zone. */
  today: string;
  /** Also logs the gap the user was shown; a missing amount needs a category for its bill. */
  log?: { gapCents: number; categoryId?: string };
}

export const bankBalances = {
  async read(_db: Database, _ctx: HouseholdContext, _today: string): Promise<BankBalance[]> {
    throw new Error('not implemented');
  },

  async update(_db: Database, _ctx: HouseholdContext, _input: BalanceUpdate): Promise<void> {
    throw new Error('not implemented');
  },
};
