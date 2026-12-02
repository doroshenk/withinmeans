-- Brokerage holdings and share trades (spec §4, §5.8, P3-01). DDL only. A share count is kept in
-- millionths of a share (spec: 6 decimal places) so no float touches it. price_updated_on is the
-- calendar date a price was last entered (null: never). A trade records what was paid or received
-- (total_cents) so it never has to be worked out again. DSQL has no foreign keys: scoping lives in
-- the repo layer.
CREATE TABLE IF NOT EXISTS holdings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL,
  ticker text NOT NULL CHECK (ticker ~ '^[A-Z]{1,6}$'),
  pay_frequency text NOT NULL CHECK (pay_frequency IN ('daily', 'weekly', 'monthly', 'none')),
  shares_micro bigint NOT NULL CHECK (shares_micro BETWEEN 0 AND 1000000000000),
  price_cents bigint NOT NULL CHECK (price_cents BETWEEN 0 AND 100000000),
  price_updated_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (household_id, ticker)
);
CREATE TABLE IF NOT EXISTS share_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL,
  date date NOT NULL,
  ticker text NOT NULL CHECK (ticker ~ '^[A-Z]{1,6}$'),
  side text NOT NULL CHECK (side IN ('buy', 'sell')),
  shares_micro bigint NOT NULL CHECK (shares_micro BETWEEN 1 AND 1000000000000),
  price_cents bigint NOT NULL CHECK (price_cents BETWEEN 0 AND 100000000),
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
