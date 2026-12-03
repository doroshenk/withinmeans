import { z } from 'zod';
import type { Week, YearMonth } from './dates';
import type { Cents } from './money';

export const OPTION_KINDS = ['put', 'call'] as const;
export type OptionKind = (typeof OPTION_KINDS)[number];

export const OPTION_STATUSES = ['open', 'expired', 'closed', 'rolled', 'assigned'] as const;
export type OptionStatus = (typeof OPTION_STATUSES)[number];

/** $10,000,000 of premium or buy-back cost in one trade. */
export const MAX_OPTION_CENTS = 1_000_000_000;
export const MAX_OPTION_CONTRACTS = 10_000;

export interface OptionTradeItem {
  id: string;
  ticker: string;
  kind: OptionKind;
  strikeCents: Cents;
  /** "YYYY-MM-DD", like the other dates. */
  expiration: string;
  contracts: number;
  openDate: string;
  /** For all the contracts. */
  premiumCents: Cents;
  status: OptionStatus;
  closeDate: string | null;
  /** What was paid to buy it back; null unless closed or rolled. */
  closeCostCents: Cents | null;
  rolledFromId: string | null;
}

export type OptionAction =
  { action: 'expired'; today: string } | { action: 'closed' | 'rolled' | 'assigned'; date: string };

export interface SharesPrompt {
  ticker: string;
  side: 'buy' | 'sell';
  sharesMicro: number;
  priceCents: Cents;
  date: string;
  text: string;
}

export function optionsIncomeByWeek(
  _trades: readonly OptionTradeItem[],
  _ym: YearMonth,
): Record<Week, Cents> {
  throw new Error('not implemented');
}

export function optionActionError(
  _trade: Pick<OptionTradeItem, 'status' | 'openDate' | 'expiration'>,
  _action: OptionAction,
): string | undefined {
  throw new Error('not implemented');
}

export function optionTermsError(_terms: {
  openDate: string;
  expiration: string;
}): string | undefined {
  throw new Error('not implemented');
}

export function recordSharesPrompt(_trade: OptionTradeItem): SharesPrompt | null {
  throw new Error('not implemented');
}

export const logOptionTradeInput = z.never();
export const expireOptionTradeInput = z.never();
export const closeOptionTradeInput = z.never();
export const rollOptionTradeInput = z.never();
export const assignOptionTradeInput = z.never();
export const removeOptionTradeInput = z.never();
