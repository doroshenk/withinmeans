import type { Bucket, IncomeData, OptionKind, ReinvestBucket, Week } from '@withinmeans/domain';
import type { HoldingsClient } from '../accounts/types';

export interface NewTradeInput {
  ticker: string;
  kind: OptionKind;
  strikeCents: number;
  /** "YYYY-MM-DD", like the other dates. */
  expiration: string;
  contracts: number;
  openDate: string;
  premiumCents: number;
}

export interface CloseTradeInput {
  id: string;
  date: string;
  costCents: number;
}

export interface RollTradeInput extends CloseTradeInput {
  strikeCents: number;
  expiration: string;
  contracts: number;
  premiumCents: number;
}

export interface NewDividendInput {
  ticker: string;
  date: string;
  amountCents: number;
}

export interface DividendWeekInput {
  ticker: string;
  weekOf: string;
  amounts: (number | null)[];
}

export interface MoveKeyInput {
  ym: string;
  week: Week;
  bucket: Bucket;
}

/** The calls the Investment income page and the sidebar money-moves card make. */
export interface IncomeClient {
  incomePage: { query: (input: { ym?: string }) => Promise<IncomeData> };
  logOptionTrade: { mutate: (input: NewTradeInput) => Promise<unknown> };
  expireOptionTrade: { mutate: (input: { id: string }) => Promise<unknown> };
  closeOptionTrade: { mutate: (input: CloseTradeInput) => Promise<unknown> };
  rollOptionTrade: { mutate: (input: RollTradeInput) => Promise<unknown> };
  assignOptionTrade: {
    mutate: (input: { id: string; date: string }) => Promise<{ prompt: { text: string } | null }>;
  };
  removeOptionTrade: { mutate: (input: { id: string }) => Promise<unknown> };
  logDividend: { mutate: (input: NewDividendInput) => Promise<unknown> };
  saveDividendWeek: { mutate: (input: DividendWeekInput) => Promise<unknown> };
  removeDividend: { mutate: (input: { id: string }) => Promise<unknown> };
  addHolding: HoldingsClient['addHolding'];
  updateHolding: HoldingsClient['updateHolding'];
  checkOffMove: { mutate: (input: MoveKeyInput & { movedCents?: number }) => Promise<unknown> };
  applyMoveSuggestion: {
    mutate: (input: MoveKeyInput & { bucket: ReinvestBucket }) => Promise<unknown>;
  };
  uncheckMove: { mutate: (input: MoveKeyInput) => Promise<unknown> };
}
