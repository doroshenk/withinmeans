-- Money moves (spec §4, §5.4, P3-08). DDL only. A row is a move that is checked off: unchecking
-- deletes it. There is one per month, week and bucket. done_at is when it was checked off;
-- created_at, set by the database like a share trade's, orders it against the brokerage cash.
-- DSQL has no foreign keys: scoping lives in the repo layer.
CREATE TABLE IF NOT EXISTS money_moves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL,
  ym text NOT NULL CHECK (ym ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  week integer NOT NULL CHECK (week BETWEEN 1 AND 4),
  bucket text NOT NULL CHECK (bucket IN ('savings', 'checking', 'reinvest_weekly', 'reinvest_monthly')),
  moved_cents bigint NOT NULL CHECK (moved_cents >= 0),
  done_at timestamptz NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (household_id, ym, week, bucket)
);
