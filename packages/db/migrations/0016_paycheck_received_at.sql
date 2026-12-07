-- When a paycheck was marked received (spec §5.8, P4-03). DDL only. An audit time: it orders a
-- paycheck against a balance entered the same day. Null for paychecks marked before this.
ALTER TABLE paychecks ADD COLUMN IF NOT EXISTS received_at timestamptz;
