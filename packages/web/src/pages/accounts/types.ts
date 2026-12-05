import type { HoldingPayFrequency, SetupAccountType } from '@withinmeans/domain';

export interface HoldingView {
  id: string;
  ticker: string;
  payFrequency: HoldingPayFrequency;
  /** Millionths of a share. */
  sharesMicro: number;
  priceCents: number;
  /** "YYYY-MM-DD"; null until a price is entered. */
  priceUpdatedOn: string | null;
}

export interface HoldingsData {
  /** "YYYY-MM-DD" in the household's time zone. */
  today: string;
  holdings: HoldingView[];
  /** Brokerage cash (spec §5.8). */
  cashCents: number;
}

export interface NewHoldingInput {
  ticker: string;
  payFrequency: HoldingPayFrequency;
  sharesMicro: number;
  priceCents: number;
}

export interface TradeInput {
  ticker: string;
  side: 'buy' | 'sell';
  /** "YYYY-MM-DD" */
  date: string;
  sharesMicro: number;
  priceCents: number;
  /** Also makes this the ticker's current price. */
  updatePrice?: boolean;
}

export interface BalanceAccount {
  id: string;
  name: string;
  type: SetupAccountType;
  balanceCents: number | null;
  /** "YYYY-MM-DD"; null until a balance is entered. */
  balanceDate: string | null;
}

export interface BalancesData {
  /** "YYYY-MM-DD" in the household's time zone. */
  today: string;
  accounts: BalanceAccount[];
}

export interface UpdateBalanceInput {
  accountId: string;
  /** "YYYY-MM-DD" */
  date: string;
  balanceCents: number;
}

/** The bank balance calls: the Accounts page and Quick Add make them. */
export interface BalancesClient {
  balancesPage: { query: () => Promise<BalancesData> };
  updateBalance: { mutate: (input: UpdateBalanceInput) => Promise<unknown> };
}

/** The brokerage calls: the Accounts page and setup step 7 make them. */
export interface HoldingsClient {
  holdingsPage: { query: () => Promise<HoldingsData> };
  addHolding: { mutate: (input: NewHoldingInput) => Promise<{ id: string }> };
  updateHolding: {
    mutate: (input: { id: string; sharesMicro?: number; priceCents?: number }) => Promise<unknown>;
  };
  removeHolding: { mutate: (input: { id: string }) => Promise<unknown> };
  recordShareTrade: { mutate: (input: TradeInput) => Promise<unknown> };
  saveBrokerageCash: { mutate: (input: { cashCents: number }) => Promise<unknown> };
}
