import type { Database } from '../db.js';

export interface MigrateCliDeps {
  /** Reads the ClusterEndpoint output of a CloudFormation stack. */
  lookupEndpoint(stack: string): Promise<string>;
  connect(endpoint: string): Database;
  /** H-05: the ARNs of the IAM roles the API and export functions run as (DataStack outputs). */
  lookupFunctionRoles(stack: string): Promise<string[]>;
  /** H-05: creates the app database role if missing and maps the given IAM roles to it. */
  prepareAppRole(db: Database, iamRoleArns: string[]): Promise<void>;
  migrate(db: Database): Promise<string[]>;
  log(line: string): void;
  /** The process environment; says whether this is the tag workflow. */
  env: Record<string, string | undefined>;
}

/** True only inside GitHub Actions on a `v*` tag run, i.e. the prod deploy workflow. */
export function isTagWorkflow(env: MigrateCliDeps['env']): boolean {
  return env['GITHUB_ACTIONS'] === 'true' && (env['GITHUB_REF'] ?? '').startsWith('refs/tags/v');
}

/** `pnpm migrate --stage dev`. Prod migrates only from the tag workflow, never a laptop. */
export async function runMigrateCli(argv: string[], deps: MigrateCliDeps): Promise<void> {
  const at = argv.indexOf('--stage');
  const stage = at === -1 ? undefined : argv[at + 1];
  if (stage === undefined) throw new Error('Usage: pnpm migrate --stage dev');
  if (stage === 'prod' && !isTagWorkflow(deps.env)) {
    throw new Error('Refusing to migrate prod from a laptop: prod migrates from the tag workflow');
  }
  if (stage !== 'dev' && stage !== 'prod')
    throw new Error(`Unknown stage "${stage}": use --stage dev`);

  const stack = `DataStack-${stage}`;
  const db = deps.connect(await deps.lookupEndpoint(stack));
  try {
    // H-05: the role the API and export connect as must exist before migrations grant it.
    await deps.prepareAppRole(db, await deps.lookupFunctionRoles(stack));
    const applied = await deps.migrate(db);
    deps.log(
      applied.length === 0 ? `${stage}: up to date` : `${stage}: applied ${applied.join(', ')}`,
    );
  } finally {
    await db.destroy();
  }
}
