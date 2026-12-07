-- The day each card's statement usually arrives (spec §4, §5.13, P4-05). DDL only.
-- Null means the 14th, so earlier rows need no change.
ALTER TABLE credit_cards ADD COLUMN IF NOT EXISTS statement_day integer;
