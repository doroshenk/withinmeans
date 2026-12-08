-- Months are whole weeks from December 2026, and some have five (spec §5.1, P4-09). DDL only.
-- Replaces the 1-4 check on money_moves.week. NOT VALID is what Aurora DSQL needs on an added
-- check; every row there already satisfies it, and new rows are checked.
ALTER TABLE money_moves DROP CONSTRAINT IF EXISTS money_moves_week_check;
ALTER TABLE money_moves DROP CONSTRAINT IF EXISTS money_moves_week_up_to_5;
ALTER TABLE money_moves
  ADD CONSTRAINT money_moves_week_up_to_5 CHECK (week BETWEEN 1 AND 5) NOT VALID;
