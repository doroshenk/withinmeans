import type { Database } from './db.js';
import { runDdl } from './ddl.js';

/**
 * H-05: the database role the API and the nightly export connect as. It may read and write the
 * app's rows (each migration grants it on the tables it creates) and nothing else: no DDL, no
 * schema_migrations. Migrations, seeding and the conformance setup still connect as `admin`.
 */
export const APP_ROLE = 'withinmeans_app';

/** Creates the role if it is missing. True when it was created. */
export async function ensureAppRole(db: Database, ddl: typeof runDdl = runDdl): Promise<boolean> {
  throw new Error('not implemented');
}

/** The `AWS IAM GRANT` statements that map each IAM role in `wanted` not yet in `mapped`. */
export function iamGrantStatements(mapped: string[], wanted: string[]): string[] {
  throw new Error('not implemented');
}

/** Creates the app role if missing and maps each IAM role to it (DSQL only: `AWS IAM GRANT`). */
export async function prepareAppRole(db: Database, iamRoleArns: string[]): Promise<void> {
  throw new Error('not implemented');
}
