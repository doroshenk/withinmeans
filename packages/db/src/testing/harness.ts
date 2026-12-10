import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { inject } from 'vitest';
import { APP_ROLE, ensureAppRole } from '../appRole.js';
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

/**
 * H-05: the app role's password on the local test Postgres only (it holds no data). On DSQL the
 * role signs in with an IAM token instead.
 */
const TEST_APP_PASSWORD = 'local-test-only';

interface Opener {
  /** Scoped to `schema` (or unscoped when omitted), as admin. */
  open(schema?: string): Database;
  /** Scoped to `schema`, as the app role. */
  openAsApp(schema: string): Database;
  /** Set on Postgres, where the app role signs in with it. */
  appPassword?: string;
}

/** Opens connections on the configured target. */
async function opener(): Promise<Opener> {
  const target = testTarget(process.env);
  if (target.kind === 'dsql') {
    return {
      open: (schema) => createDsqlDb(target.endpoint, schema),
      openAsApp: (schema) => createDsqlDb(target.endpoint, schema, APP_ROLE),
    };
  }
  const url = target.kind === 'url' ? target.url : await fileDatabaseUrl();
  const asApp = new URL(url);
  asApp.username = APP_ROLE;
  asApp.password = TEST_APP_PASSWORD;
  return {
    open: (schema) =>
      createDb(
        schema === undefined
          ? { connectionString: url, max: 1 }
          : { connectionString: url, options: `-c search_path=${schema}` },
      ),
    openAsApp: (schema) =>
      createDb({ connectionString: asApp.href, max: 1, options: `-c search_path=${schema}` }),
    appPassword: TEST_APP_PASSWORD,
  };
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
  const { open, openAsApp, appPassword } = await opener();
  const schema = `t_${randomUUID().replaceAll('-', '')}`;
  const admin = open();
  try {
    // H-05: migrations grant the app role, so it must exist first (as `pnpm migrate` ensures).
    await ensureAppRole(admin, runTestDdl, appPassword);
    await runTestDdl(admin, `CREATE SCHEMA ${quoteIdent(schema)}`);
  } finally {
    await admin.destroy();
  }

  const db = open(schema);
  const destroy = (options?: TeardownOptions): Promise<void> =>
    dropTestSchema(db, schema, runTestDdl, options);
  try {
    await migrate(db, MIGRATIONS_DIR, runTestDdl);
    // The role uses `public` by default (DSQL refuses a grant on it); here it gets this test's schema.
    await runTestDdl(db, `GRANT USAGE ON SCHEMA ${quoteIdent(schema)} TO ${APP_ROLE}`);
  } catch (error) {
    // The caller gets nothing to destroy. A schema that cannot be dropped now is swept later.
    await destroy().catch(() => undefined);
    throw error;
  }
  return { db, schema, destroy, openAsApp: () => openAsApp(schema) };
}
