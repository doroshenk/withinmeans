import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { inject } from 'vitest';
import { createDb, type Database } from '../db.js';
import { runDdl } from '../ddl.js';
import { createDsqlDb } from '../dsql.js';
import { migrate, MIGRATIONS_DIR } from '../migrate.js';
import { withRetry } from '../retry.js';
import { createFileDatabase } from './server.js';
import { testTarget } from './target.js';
import { dropTestSchema, type TeardownOptions } from './teardown.js';

export interface TestDb {
  db: Database;
  schema: string;
  /** H-05: a new connection to the same schema as the app's database role. Destroy it. */
  openAsApp(): Database;
  destroy(options?: TeardownOptions): Promise<void>;
}

let fileDatabase: Promise<string> | undefined;

async function runOnServer(url: string, statement: string): Promise<void> {
  const db = createDb({ connectionString: url, max: 1 });
  try {
    await sql.raw(statement).execute(db);
  } finally {
    await db.destroy();
  }
}

/** This test file's own database on the run's Postgres 16 server (see `globalSetup.ts`). */
async function fileDatabaseUrl(): Promise<string> {
  const server = inject('postgresServerUrl');
  if (server === undefined) {
    throw new Error('No test Postgres server: add testing/globalSetup.ts to this Vitest project');
  }
  fileDatabase ??= createFileDatabase(server, runOnServer);
  return fileDatabase;
}

/** Opens a connection scoped to `schema` (or unscoped when omitted) on the configured target. */
async function opener(): Promise<(schema?: string) => Database> {
  const target = testTarget(process.env);
  if (target.kind === 'dsql') return (schema) => createDsqlDb(target.endpoint, schema);
  const url = target.kind === 'url' ? target.url : await fileDatabaseUrl();
  return (schema) =>
    createDb(
      schema === undefined
        ? { connectionString: url, max: 1 }
        : { connectionString: url, options: `-c search_path=${schema}` },
    );
}

const quoteIdent = (name: string): string => `"${name.replaceAll('"', '""')}"`;

/** `runDdl` for the harness's own schema changes, which collide with other test files'. */
export async function runTestDdl(
  db: Database,
  statement: string,
  onRetry?: (error: unknown) => void,
): Promise<void> {
  // Each try here is itself runDdl's 12, with a longer pause between them.
  await withRetry(() => runDdl(db, statement, onRetry), {
    maxTries: 10,
    delayMs: 200,
    random: Math.random,
    ...(onRetry && { onRetry }),
  });
}

/**
 * Gives the caller a fresh schema with all migrations applied, and drops it afterwards (see
 * `teardown.ts`). Runs on Docker Postgres by default, or on the real DSQL cluster when
 * DSQL_ENDPOINT is set (the conformance run).
 */
export async function createTestDb(): Promise<TestDb> {
  const open = await opener();
  const schema = `t_${randomUUID().replaceAll('-', '')}`;
  const admin = open();
  await runTestDdl(admin, `CREATE SCHEMA ${quoteIdent(schema)}`);
  await admin.destroy();

  const db = open(schema);
  const destroy = (options?: TeardownOptions): Promise<void> =>
    dropTestSchema(db, schema, runTestDdl, options);
  try {
    await migrate(db, MIGRATIONS_DIR, runTestDdl);
  } catch (error) {
    // The caller gets nothing to destroy. A schema that cannot be dropped now is swept later.
    await destroy().catch(() => undefined);
    throw error;
  }
  const openAsApp = (): Database => {
    throw new Error('not implemented');
  };
  return { db, schema, destroy, openAsApp };
}
