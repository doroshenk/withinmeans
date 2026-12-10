import { sql } from 'kysely';
import type { Database } from './db.js';
import { runDdl } from './ddl.js';

/**
 * H-05: the database role the API and the nightly export connect as. It may read and write the
 * app's rows (each migration grants it on the tables it creates) and nothing else: no DDL, no
 * schema_migrations. Migrations, seeding and the conformance setup still connect as `admin`.
 */
export const APP_ROLE = 'withinmeans_app';

/** Only the plain role ARN DSQL maps (never an assumed-role session ARN). */
const IAM_ROLE_ARN = /^arn:aws:iam::\d{12}:role\/[\w+=,.@/-]+$/;

/** Another run created the role between our check and our CREATE (duplicate object or key). */
const isAlreadyThere = (error: unknown): boolean =>
  ['42710', '23505'].includes((error as { code?: string }).code ?? '');

/**
 * Creates the role if it is missing. True when it was created. `password` is for the local test
 * Postgres only: on DSQL a role signs in with an IAM token.
 */
export async function ensureAppRole(
  db: Database,
  ddl: typeof runDdl = runDdl,
  password?: string,
): Promise<boolean> {
  const { rows } = await sql`SELECT 1 FROM pg_roles WHERE rolname = ${APP_ROLE}`.execute(db);
  if (rows.length > 0) return false;
  const withPassword =
    password === undefined ? '' : ` PASSWORD '${password.replaceAll("'", "''")}'`;
  try {
    await ddl(db, `CREATE ROLE ${APP_ROLE} WITH LOGIN${withPassword}`);
    return true;
  } catch (error) {
    if (isAlreadyThere(error)) return false;
    throw error;
  }
}

/** The `AWS IAM GRANT` statements that map each IAM role in `wanted` not yet in `mapped`. */
export function iamGrantStatements(mapped: string[], wanted: string[]): string[] {
  for (const arn of wanted) {
    if (!IAM_ROLE_ARN.test(arn)) throw new Error(`Not an IAM role ARN: ${arn}`);
  }
  return [...new Set(wanted)]
    .filter((arn) => !mapped.includes(arn))
    .map((arn) => `AWS IAM GRANT ${APP_ROLE} TO '${arn}'`);
}

/** Creates the app role if missing and maps each IAM role to it (DSQL only: `AWS IAM GRANT`). */
export async function prepareAppRole(db: Database, iamRoleArns: string[]): Promise<void> {
  await ensureAppRole(db);
  const { rows } = await sql<{ arn: string }>`
    SELECT arn FROM sys.iam_pg_role_mappings WHERE pg_role_name = ${APP_ROLE}`.execute(db);
  const statements = iamGrantStatements(
    rows.map((r) => r.arn),
    iamRoleArns,
  );
  for (const statement of statements) await runDdl(db, statement);
}
