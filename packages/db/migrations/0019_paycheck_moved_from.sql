-- P4-06. DDL only. The payday a paycheck was first expected on, set when "Start month" moves one
-- that was not marked received into the next month. Null for every other paycheck. A moved one
-- sits on a date that is not a payday, so editing or stopping its schedule must leave it alone.
ALTER TABLE paychecks ADD COLUMN IF NOT EXISTS moved_from date;
