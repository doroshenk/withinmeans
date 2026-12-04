/** How long one `destroy()` may take before it leaves its schema behind. */
export const TEARDOWN_BUDGET_MS = Number.POSITIVE_INFINITY;

export interface TeardownLog {
  info(line: string): void;
  warn(line: string): void;
}

export interface TeardownOptions {
  budgetMs?: number;
  /** How often a statement that has not returned is reported. */
  heartbeatMs?: number;
  /** Report every drop, not only the slow or retried ones. On by default on DSQL. */
  logEveryDrop?: boolean;
  log?: TeardownLog;
}
