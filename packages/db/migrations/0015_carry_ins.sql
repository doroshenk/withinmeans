-- What each bucket carries into a month (spec §4, §5.4, P3-08). DDL only. It is the prior month's
-- week-4 carry-out, written when the month starts (P4-06); no row means $0. It can be below zero
-- when income was removed after it had been moved. DSQL has no foreign keys.
CREATE TABLE IF NOT EXISTS carry_ins (
  household_id uuid NOT NULL,
  ym text NOT NULL CHECK (ym ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  bucket text NOT NULL CHECK (bucket IN ('savings', 'checking', 'reinvest_weekly', 'reinvest_monthly')),
  amount_cents bigint NOT NULL,
  PRIMARY KEY (household_id, ym, bucket)
);
