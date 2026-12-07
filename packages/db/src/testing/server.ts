import { randomUUID } from 'node:crypto';
import { testTarget } from './target.js';

/** A Postgres server that lasts for one test run. */
export interface PostgresServer {
  url: string;
  stop(): Promise<void>;
}

declare module 'vitest' {
  export interface ProvidedContext {
    /** Set by `globalSetup.ts` when the run starts its own server. */
    postgresServerUrl: string | undefined;
  }
}

/**
 * Starts the run's one server and tells the test files where it is. Returns the teardown, or
 * nothing when the environment already says where to run.
 */
export async function provideRunServer(
  env: Record<string, string | undefined>,
  provide: (key: 'postgresServerUrl', url: string) => void,
  start: () => Promise<PostgresServer>,
): Promise<(() => Promise<void>) | undefined> {
  if (testTarget(env).kind !== 'container') return undefined;
  const server = await start();
  provide('postgresServerUrl', server.url);
  return () => server.stop();
}

/**
 * Makes a database for one test file on the shared server and returns its URL. A file's schema
 * sweep only sees its own database, so it cannot drop another file's schemas.
 */
export async function createFileDatabase(
  serverUrl: string,
  execute: (url: string, statement: string) => Promise<void>,
): Promise<string> {
  const name = `f_${randomUUID().replaceAll('-', '')}`;
  await execute(serverUrl, `CREATE DATABASE ${name}`);
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  return url.href;
}

/**
 * The DSQL cluster to clear of leftover schemas before the run, if any. Only the db project does
 * it (the conformance run): a sweep drops the schemas of any run under way on the cluster.
 */
export function clusterToSweep(
  env: Record<string, string | undefined>,
  projectName: string,
): string | undefined {
  const target = testTarget(env);
  return target.kind === 'dsql' && projectName === 'db' ? target.endpoint : undefined;
}
