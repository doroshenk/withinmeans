import type { Database } from '../db.js';
import { isTagWorkflow } from './migrateCli.js';

export interface WakeCliDeps {
  /** Reads the ClusterEndpoint output of a CloudFormation stack. */
  lookupEndpoint(stack: string): Promise<string>;
  connect(endpoint: string): Database;
  /** Runs one query that reads nothing. */
  ping(db: Database): Promise<void>;
  log(line: string): void;
  /** The process environment; says whether this is the tag workflow. */
  env: Record<string, string | undefined>;
}

/**
 * `pnpm wake --stage dev`. Connects to the stage's cluster and runs one query that reads nothing,
 * which brings an idle Aurora DSQL cluster back to Active (AWS Backup refuses an idle one). It fails
 * when the cluster can't be reached. Prod follows the migration's rule: the tag workflow only.
 */
export async function runWakeCli(argv: string[], deps: WakeCliDeps): Promise<void> {
  const at = argv.indexOf('--stage');
  const stage = at === -1 ? undefined : argv[at + 1];
  if (stage === undefined) throw new Error('Usage: pnpm wake --stage dev');
  if (stage === 'prod' && !isTagWorkflow(deps.env)) {
    throw new Error('Refusing to wake prod from a laptop: prod is reached from the tag workflow');
  }
  if (stage !== 'dev' && stage !== 'prod')
    throw new Error(`Unknown stage "${stage}": use --stage dev`);

  const db = deps.connect(await deps.lookupEndpoint(`DataStack-${stage}`));
  try {
    await deps.ping(db);
    deps.log(`${stage}: cluster is reachable`);
  } finally {
    await db.destroy();
  }
}
