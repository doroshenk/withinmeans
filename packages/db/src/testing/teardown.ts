import { sql } from 'kysely';
import type { Database } from '../db.js';
import { withRetry } from '../retry.js';
import { testTarget } from './target.js';

/**
 * How long one `destroy()` may take before it leaves its schema behind. Below the 120 s hook
 * timeout, and long enough for a teardown that is only slow: a schema left behind counts against
 * DSQL's limit.
 */
export const TEARDOWN_BUDGET_MS = 90_000;
const HEARTBEAT_MS = 10_000;
/** Off DSQL, a step that needed no retry is only reported when it took at least this long. */
const SLOW_MS = 1_000;

/** The budget for each schema in a hook that destroys several. */
export const SHARED_HOOK_BUDGET_MS = 35_000;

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

type OnRetry = (error: unknown) => void;
export type RunStatement = (db: Database, statement: string, onRetry: OnRetry) => Promise<void>;

interface Step {
  name: string;
  startedAt: number;
  retries: number;
  /** Error code of the last conflict. Only the code is logged, never the message. */
  lastCode?: string;
  heartbeat: ReturnType<typeof setInterval>;
}

const quoteIdent = (name: string): string => `"${name.replaceAll('"', '""')}"`;
const codeOf = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : 'no code';
const since = (start: number): number => Math.round(performance.now() - start);
const retried = ({ retries, lastCode }: Step): string =>
  `${retries} ${retries === 1 ? 'retry' : 'retries'}${lastCode === undefined ? '' : ` (last ${lastCode})`}`;

class GaveUp extends Error {}

/** DSQL's catalog conflicts (and Postgres's serialization failure): what `withRetry` retries. */
const isConflict = (error: unknown): boolean => ['40001', 'OC000', 'OC001'].includes(codeOf(error));

/**
 * Drops a test schema: its tables one at a time (DSQL allows one DDL statement per transaction),
 * then the schema, then closes `db`. Each step is timed and its retries counted, and a step that
 * has not returned is reported while it runs. When the budget runs out it warns and returns,
 * leaving what is left to the next run's sweep (`sweep.ts`). Any other error is thrown.
 * Only schema names, table names, timings and error codes are logged.
 */
export async function dropTestSchema(
  db: Database,
  schema: string,
  run: RunStatement,
  options: TeardownOptions = {},
): Promise<void> {
  const {
    budgetMs = TEARDOWN_BUDGET_MS,
    heartbeatMs = HEARTBEAT_MS,
    logEveryDrop = testTarget(process.env).kind === 'dsql',
    log = console,
  } = options;
  const say = (text: string): string => `teardown ${schema}: ${text}`;
  let gaveUp = false;
  let current: Step | undefined;
  let schemaDropped = false;
  let closing = false;

  async function step<T>(name: string, work: (onRetry: OnRetry) => Promise<T>): Promise<T> {
    if (gaveUp) throw new GaveUp();
    const s: Step = {
      name,
      startedAt: performance.now(),
      retries: 0,
      heartbeat: setInterval(() => {
        log.info(say(`${name} still running after ${since(s.startedAt)} ms, ${retried(s)}`));
      }, heartbeatMs),
    };
    current = s;
    try {
      const result = await work((error) => {
        // Throwing here ends the retry loop of a teardown nobody is waiting for any more.
        if (gaveUp) throw new GaveUp();
        s.retries += 1;
        s.lastCode = codeOf(error);
      });
      const took = since(s.startedAt);
      if (!gaveUp && (logEveryDrop || s.retries > 0 || took >= SLOW_MS)) {
        log.info(say(`${name} took ${took} ms, ${retried(s)}`));
      }
      return result;
    } catch (error) {
      if (!gaveUp) {
        log.warn(
          say(`${name} failed after ${since(s.startedAt)} ms, ${retried(s)}: ${codeOf(error)}`),
        );
      }
      throw error;
    } finally {
      clearInterval(s.heartbeat);
    }
  }

  async function drop(): Promise<void> {
    const tables = await step('listing tables', (onRetry) =>
      withRetry(
        () =>
          sql<{
            table_name: string;
          }>`SELECT table_name FROM information_schema.tables
            WHERE table_schema = ${schema}`.execute(db),
        { maxTries: 12, delayMs: 25, onRetry },
      ),
    );
    const statements = tables.rows.map(
      ({ table_name }) => `DROP TABLE ${quoteIdent(schema)}.${quoteIdent(table_name)}`,
    );
    for (const statement of [...statements, `DROP SCHEMA ${quoteIdent(schema)}`]) {
      await step(statement, (onRetry) => run(db, statement, onRetry));
    }
    schemaDropped = true;
    await step('closing the connection pool', () => {
      closing = true;
      return db.destroy();
    });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<'expired'>((resolve) => {
    timer = setTimeout(() => resolve('expired'), budgetMs);
  });
  // Conflicts that outlast every retry are the same as running out of time: the schema is left
  // for the sweep. A different error still fails.
  let conflictCode = '';
  const dropped = drop().then(
    () => 'done' as const,
    (error: unknown) => {
      if (!isConflict(error)) throw error;
      conflictCode = codeOf(error);
      return 'conflicts' as const;
    },
  );
  const outcome = await Promise.race([dropped, expired]).finally(() => clearTimeout(timer));
  if (outcome === 'done') return;

  gaveUp = true;
  let stuck = '';
  if (current !== undefined) {
    clearInterval(current.heartbeat);
    stuck = `, stuck on ${current.name} (running ${since(current.startedAt)} ms, ${retried(current)})`;
  }
  const why =
    outcome === 'conflicts' ? `every retry conflicted (last ${conflictCode})` : `${budgetMs} ms`;
  const left = schemaDropped
    ? 'The schema is already dropped.'
    : "Leaving the schema for the next run's sweep; it counts against DSQL's 10-schema limit until then.";
  log.warn(say(`gave up after ${why}${stuck}. ${left}`));
  // Not awaited: closing waits for the stuck statement's connection.
  if (!closing) db.destroy().catch(() => undefined);
}
