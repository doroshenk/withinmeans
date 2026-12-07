import type {
  AccountSummary,
  ForecastData,
  HoldingPayFrequency,
  SetupAccountType,
} from '@withinmeans/domain';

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
  isPrimaryChecking: boolean;
  /** Recorded in or out since that balance; null until a balance is entered. */
  sinceCents: number | null;
}

export interface BalancesData {
  /** "YYYY-MM-DD" in the household's time zone. */
  today: string;
  accounts: BalanceAccount[];
  /** For the one-time bill a gap can be logged as. */
  categories: { id: string; name: string }[];
}

export interface UpdateBalanceInput {
  accountId: string;
  /** "YYYY-MM-DD" */
  date: string;
  balanceCents: number;
  /** Also logs the gap that was shown, as a one-time bill or income. */
  log?: { gapCents: number; categoryId?: string };
}

export type AccountsSummaryData = AccountSummary & {
  /** "YYYY-MM-DD" in the household's time zone. */
  today: string;
};

/** The checking forecast calls: the Accounts page makes both, the Dashboard only reads. */
export interface ForecastClient {
  forecastPage: { query: () => Promise<ForecastData> };
  setCushion: { mutate: (input: { cushionCents: number }) => Promise<unknown> };
}

/** What only the Accounts page asks for: the tiles, and adding an account. */
export interface AccountsPageCalls {
  accountsSummary: { query: () => Promise<AccountsSummaryData> };
  addAccount: {
    mutate: (input: {
      name: string;
      type: SetupAccountType;
      balanceCents: number;
    }) => Promise<unknown>;
  };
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
