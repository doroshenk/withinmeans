-- H-05. DDL only (GRANT counts as a schema change). The API and the nightly export connect as
-- withinmeans_app, which `pnpm migrate` creates before running this. It may read and write the
-- rows of every table below and change nothing else. A migration that creates a table must grant
-- it the same way (CLAUDE.md, new table checklist; a test fails otherwise). No grant on the public
-- schema itself: DSQL refuses one (a system entity). Like Postgres, it lets every role use public.
GRANT SELECT, INSERT, UPDATE, DELETE ON accounts TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON balance_snapshots TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON bills TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON card_statements TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON carry_ins TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON categories TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON credit_cards TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON dividend_payments TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON holdings TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON households TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON invites TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON memberships TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON money_moves TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON months TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON option_trades TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON other_income TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON pay_schedules TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON paychecks TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON recurring_bills TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON setup_progress TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON share_trades TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON split_settings TO withinmeans_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON users TO withinmeans_app;
