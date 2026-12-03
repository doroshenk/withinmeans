-- Dividend payments (spec §4, §5.3, P3-03). DDL only. income_type is kept on the payment, taken
-- from the holding's pay frequency when it is logged (a daily payer is weekly), so changing or
-- removing a holding never moves past income. DSQL has no foreign keys: scoping lives in the repo.
CREATE TABLE IF NOT EXISTS dividend_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL,
  date date NOT NULL,
  ticker text NOT NULL CHECK (ticker ~ '^[A-Z]{1,6}$'),
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 1000000000),
  income_type text NOT NULL CHECK (income_type IN ('weekly', 'monthly')),
  created_at timestamptz NOT NULL DEFAULT now()
);
