import type { Database } from '../db.js';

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

export async function runWakeCli(_argv: string[], _deps: WakeCliDeps): Promise<void> {
  throw new Error('not implemented');
}
