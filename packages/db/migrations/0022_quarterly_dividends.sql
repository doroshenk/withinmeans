-- Quarterly dividends and a reinvest bucket for quarterly payers (F-04). DDL only, and additive:
-- every row already saved stays valid and nothing is rewritten. Each check below is replaced to
-- accept the new value; NOT VALID is what Aurora DSQL needs on an added check (as in 0018), and
-- new rows are checked. The API from before F-04 runs on this schema for a few minutes of a
-- deploy, so every check still accepts what it writes.

-- Holdings can pay quarterly.
ALTER TABLE holdings DROP CONSTRAINT IF EXISTS holdings_pay_frequency_check;
ALTER TABLE holdings DROP CONSTRAINT IF EXISTS holdings_pay_frequency_known;
ALTER TABLE holdings
  ADD CONSTRAINT holdings_pay_frequency_known
  CHECK (pay_frequency IN ('daily', 'weekly', 'monthly', 'quarterly', 'none')) NOT VALID;

-- A quarterly payer's payments are quarterly income.
ALTER TABLE dividend_payments DROP CONSTRAINT IF EXISTS dividend_payments_income_type_check;
ALTER TABLE dividend_payments DROP CONSTRAINT IF EXISTS dividend_payments_income_type_known;
ALTER TABLE dividend_payments
  ADD CONSTRAINT dividend_payments_income_type_known
  CHECK (income_type IN ('weekly', 'monthly', 'quarterly')) NOT VALID;

-- Splits: a quarterly income type, and a fifth percentage. The column is nullable because DSQL
-- adds a column with no default; a NULL (every row saved before F-04) reads as 0.
ALTER TABLE split_settings ADD COLUMN IF NOT EXISTS reinvest_quarterly_pct integer;
ALTER TABLE split_settings DROP CONSTRAINT IF EXISTS split_settings_reinvest_quarterly_pct_range;
ALTER TABLE split_settings
  ADD CONSTRAINT split_settings_reinvest_quarterly_pct_range
  CHECK (reinvest_quarterly_pct BETWEEN 0 AND 100) NOT VALID;
ALTER TABLE split_settings DROP CONSTRAINT IF EXISTS split_settings_income_type_check;
ALTER TABLE split_settings DROP CONSTRAINT IF EXISTS split_settings_income_type_known;
ALTER TABLE split_settings
  ADD CONSTRAINT split_settings_income_type_known
  CHECK (income_type IN ('options', 'weekly', 'monthly', 'quarterly')) NOT VALID;
ALTER TABLE split_settings DROP CONSTRAINT IF EXISTS split_settings_check;
ALTER TABLE split_settings DROP CONSTRAINT IF EXISTS split_settings_total_100;
ALTER TABLE split_settings
  ADD CONSTRAINT split_settings_total_100
  CHECK (
    savings_pct + checking_pct + reinvest_weekly_pct + reinvest_monthly_pct
      + COALESCE(reinvest_quarterly_pct, 0) = 100
  ) NOT VALID;

-- Money moves and carry-ins can be for reinvest quarterly.
ALTER TABLE money_moves DROP CONSTRAINT IF EXISTS money_moves_bucket_check;
ALTER TABLE money_moves DROP CONSTRAINT IF EXISTS money_moves_bucket_known;
ALTER TABLE money_moves
  ADD CONSTRAINT money_moves_bucket_known
  CHECK (bucket IN ('savings', 'checking', 'reinvest_weekly', 'reinvest_monthly', 'reinvest_quarterly')) NOT VALID;
ALTER TABLE carry_ins DROP CONSTRAINT IF EXISTS carry_ins_bucket_check;
ALTER TABLE carry_ins DROP CONSTRAINT IF EXISTS carry_ins_bucket_known;
ALTER TABLE carry_ins
  ADD CONSTRAINT carry_ins_bucket_known
  CHECK (bucket IN ('savings', 'checking', 'reinvest_weekly', 'reinvest_monthly', 'reinvest_quarterly')) NOT VALID;
