-- Splits of investment income by month (spec §4, §5.2, P3-05). DDL only. A row applies from
-- effective_ym until a later one for the same income type; there is one per month and type. DSQL
-- has no foreign keys: scoping lives in the repo layer.
CREATE TABLE IF NOT EXISTS split_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL,
  effective_ym text NOT NULL CHECK (effective_ym ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  income_type text NOT NULL CHECK (income_type IN ('options', 'weekly', 'monthly')),
  savings_pct integer NOT NULL CHECK (savings_pct BETWEEN 0 AND 100),
  checking_pct integer NOT NULL CHECK (checking_pct BETWEEN 0 AND 100),
  reinvest_weekly_pct integer NOT NULL CHECK (reinvest_weekly_pct BETWEEN 0 AND 100),
  reinvest_monthly_pct integer NOT NULL CHECK (reinvest_monthly_pct BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (savings_pct + checking_pct + reinvest_weekly_pct + reinvest_monthly_pct = 100),
  UNIQUE (household_id, effective_ym, income_type)
);
