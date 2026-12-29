import type { Bucket, OtherIncomeType } from '@withinmeans/domain';
import { type ColumnType, Kysely, PostgresDialect, type Generated } from 'kysely';
import pg from 'pg';

// bigint (money in cents) as number: safe far beyond any household's cents.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
// DATE stays a 'YYYY-MM-DD' string so no time zone can shift a business date.
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);

export interface HouseholdsTable {
  id: Generated<string>;
  name: string;
  mode: 'solo' | 'duo';
  timezone: string;
  cushion_cents: Generated<number>;
  first_month: string;
  created_at: Generated<Date>;
}

export interface UsersTable {
  id: Generated<string>;
  email: string;
  name: string;
  cognito_sub: string;
  created_at: Generated<Date>;
}

export interface MembershipsTable {
  household_id: string;
  user_id: string;
  role: 'owner' | 'full' | 'view';
}

export interface InvitesTable {
  id: Generated<string>;
  household_id: string;
  name: string;
  email: string;
  role: 'full' | 'view';
  note: Generated<string>;
  token: string;
  expires_at: Date;
  accepted_at: Date | null;
  invited_by: string;
  created_at: Generated<Date>;
}

export interface MonthsTable {
  household_id: string;
  ym: string;
  status: Generated<'open' | 'closed'>;
  started_at: Date;
  closed_at: Date | null;
}

export interface CategoriesTable {
  id: Generated<string>;
  household_id: string;
  name: string;
  name_key: string;
  color_index: Generated<number>;
  sort: Generated<number>;
  archived_at: Date | null;
}

export type AccountType = 'checking' | 'savings' | 'cash' | 'brokerage';

export interface AccountsTable {
  id: Generated<string>;
  household_id: string;
  name: string;
  type: AccountType;
  is_primary_checking: Generated<boolean>;
  created_at: Generated<Date>;
  archived_at: Date | null;
}

export interface BalanceSnapshotsTable {
  id: Generated<string>;
  household_id: string;
  account_id: string;
  /** 'YYYY-MM-DD' */
  date: string;
  balance_cents: number;
  note: Generated<string>;
  created_at: Generated<Date>;
}

export interface CreditCardsTable {
  id: Generated<string>;
  household_id: string;
  nickname: string;
  /** 1 to 31. */
  due_day: number;
  usual_plan: 'full' | 'min' | 'varies';
  statement_day: ColumnType<number | null, number | null | undefined, number | null>;
  archived_at: Date | null;
  created_at: Generated<Date>;
}

export interface CardStatementsTable {
  id: Generated<string>;
  household_id: string;
  card_id: string;
  ym: string;
  statement_cents: number;
  minimum_cents: number;
  planned_payment_cents: number;
  paid_cents: number | null;
  paid_at: Date | null;
  /** 'YYYY-MM-DD' in month `ym`; null means the card's due day. */
  due_date: Generated<string | null>;
  created_at: Generated<Date>;
}

export interface RecurringBillsTable {
  id: Generated<string>;
  household_id: string;
  name: string;
  estimate_cents: number;
  due_day: number;
  category_id: string;
  autopay: Generated<boolean>;
  account_id: string | null;
  start_ym: string;
  end_ym: string | null;
  created_at: Generated<Date>;
}

export interface BillsTable {
  id: Generated<string>;
  household_id: string;
  ym: string;
  /** Null for a one-time bill. */
  recurring_bill_id: string | null;
  name: string;
  category_id: string;
  /** 'YYYY-MM-DD' */
  due_date: string;
  estimate_cents: number | null;
  actual_cents: number | null;
  paid_at: Date | null;
  kind: 'recurring' | 'one_time';
  created_at: Generated<Date>;
}

export interface PaySchedulesTable {
  id: Generated<string>;
  household_id: string;
  name: string;
  frequency: 'weekly' | 'biweekly' | 'semimonthly' | 'monthly';
  /** 'YYYY-MM-DD' */
  anchor_date: string;
  semimonthly_day_1: number | null;
  semimonthly_day_2: number | null;
  usual_cents: number;
  account_id: string | null;
  /** 'YYYY-MM-DD' */
  ended_on: string | null;
  created_at: Generated<Date>;
}

export interface PaychecksTable {
  id: Generated<string>;
  household_id: string;
  schedule_id: string;
  /** 'YYYY-MM-DD' */
  expected_date: string;
  expected_cents: number;
  /** 'YYYY-MM-DD'; null until received, like received_cents. */
  received_date: string | null;
  received_cents: number | null;
  /** When it was first marked received; null until then (and for ones marked before P4-03). */
  received_at: ColumnType<Date | null, Date | null | undefined, Date | null>;
  /** The payday it was first expected on, if "Start month" moved it into the next month. */
  moved_from: ColumnType<string | null, string | null | undefined, string | null>;
  created_at: Generated<Date>;
}

export interface OtherIncomeTable {
  id: Generated<string>;
  household_id: string;
  /** 'YYYY-MM-DD' */
  date: string;
  source: string;
  type: OtherIncomeType;
  amount_cents: number;
  account_id: string | null;
  note: string | null;
  created_at: Generated<Date>;
}

export interface HoldingsTable {
  id: Generated<string>;
  household_id: string;
  /** 1 to 6 capital letters. */
  ticker: string;
  pay_frequency: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'none';
  /** Millionths of a share. */
  shares_micro: number;
  price_cents: number;
  /** 'YYYY-MM-DD'; null until a price is entered. */
  price_updated_on: string | null;
  created_at: Generated<Date>;
}

export interface SplitSettingsTable {
  id: Generated<string>;
  household_id: string;
  /** 'YYYY-MM' */
  effective_ym: string;
  income_type: 'options' | 'weekly' | 'monthly' | 'quarterly';
  savings_pct: number;
  checking_pct: number;
  reinvest_weekly_pct: number;
  reinvest_monthly_pct: number;
  /** F-04. NULL on rows saved before it, which reads as 0. */
  reinvest_quarterly_pct: ColumnType<number | null, number | null | undefined, number | null>;
  created_at: Generated<Date>;
}

export interface MoneyMovesTable {
  id: Generated<string>;
  household_id: string;
  /** 'YYYY-MM' */
  ym: string;
  /** 1 to 4. */
  week: number;
  bucket: Bucket;
  moved_cents: number;
  done_at: Date;
  note: Generated<string>;
  created_at: Generated<Date>;
}

export interface CarryInsTable {
  household_id: string;
  /** 'YYYY-MM' */
  ym: string;
  bucket: Bucket;
  amount_cents: number;
}

export interface DividendPaymentsTable {
  id: Generated<string>;
  household_id: string;
  /** 'YYYY-MM-DD' */
  date: string;
  ticker: string;
  amount_cents: number;
  income_type: 'weekly' | 'monthly' | 'quarterly';
  created_at: Generated<Date>;
}

export interface OptionTradesTable {
  id: Generated<string>;
  household_id: string;
  ticker: string;
  kind: 'put' | 'call';
  strike_cents: number;
  /** 'YYYY-MM-DD' */
  expiration: string;
  contracts: number;
  /** 'YYYY-MM-DD' */
  open_date: string;
  /** For all the contracts, like close_cost_cents. */
  premium_cents: number;
  status: Generated<'open' | 'expired' | 'closed' | 'rolled' | 'assigned'>;
  /** 'YYYY-MM-DD'; null while open. */
  close_date: Generated<string | null>;
  /** Only for a closed or rolled trade. */
  close_cost_cents: Generated<number | null>;
  rolled_from_id: Generated<string | null>;
  created_at: Generated<Date>;
}

export interface ShareTradesTable {
  id: Generated<string>;
  household_id: string;
  /** 'YYYY-MM-DD' */
  date: string;
  ticker: string;
  side: 'buy' | 'sell';
  shares_micro: number;
  price_cents: number;
  total_cents: number;
  created_at: Generated<Date>;
}

export interface SetupProgressTable {
  household_id: string;
  step: number;
  status: 'done' | 'skipped';
  updated_at: Generated<Date>;
}

export interface DB {
  households: HouseholdsTable;
  users: UsersTable;
  memberships: MembershipsTable;
  invites: InvitesTable;
  months: MonthsTable;
  categories: CategoriesTable;
  accounts: AccountsTable;
  balance_snapshots: BalanceSnapshotsTable;
  recurring_bills: RecurringBillsTable;
  setup_progress: SetupProgressTable;
  bills: BillsTable;
  pay_schedules: PaySchedulesTable;
  paychecks: PaychecksTable;
  other_income: OtherIncomeTable;
  credit_cards: CreditCardsTable;
  card_statements: CardStatementsTable;
  holdings: HoldingsTable;
  share_trades: ShareTradesTable;
  option_trades: OptionTradesTable;
  dividend_payments: DividendPaymentsTable;
  split_settings: SplitSettingsTable;
  money_moves: MoneyMovesTable;
  carry_ins: CarryInsTable;
}

export type Database = Kysely<DB>;

/** The only place a connection pool is created. `options` can set e.g. search_path. */
export function createDb(config: pg.PoolConfig): Database {
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool: new pg.Pool(config) }) });
}
