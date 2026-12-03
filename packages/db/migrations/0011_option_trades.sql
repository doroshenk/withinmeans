-- Options trades (spec §4, §5.3, P3-02). DDL only. premium_cents and close_cost_cents are totals for
-- all the contracts. Only a trade bought back (closed or rolled) has a cost; every trade that is no
-- longer open has the date that happened. A roll's new trade points back with rolled_from_id, and a
-- trade is rolled at most once. DSQL has no foreign keys: scoping lives in the repo layer.
CREATE TABLE IF NOT EXISTS option_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL,
  ticker text NOT NULL CHECK (ticker ~ '^[A-Z]{1,6}$'),
  kind text NOT NULL CHECK (kind IN ('put', 'call')),
  strike_cents bigint NOT NULL CHECK (strike_cents BETWEEN 1 AND 100000000),
  expiration date NOT NULL,
  contracts integer NOT NULL CHECK (contracts BETWEEN 1 AND 10000),
  open_date date NOT NULL,
  premium_cents bigint NOT NULL CHECK (premium_cents BETWEEN 1 AND 1000000000),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'expired', 'closed', 'rolled', 'assigned')),
  close_date date,
  close_cost_cents bigint CHECK (close_cost_cents BETWEEN 0 AND 1000000000),
  rolled_from_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expiration >= open_date),
  CHECK ((status = 'open') = (close_date IS NULL)),
  CHECK ((status IN ('closed', 'rolled')) = (close_cost_cents IS NOT NULL)),
  UNIQUE (household_id, rolled_from_id)
);
