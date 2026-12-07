export type TestTarget =
  { kind: 'dsql'; endpoint: string } | { kind: 'url'; url: string } | { kind: 'container' };

/** Where the repository suite runs: the real DSQL cluster, a given Postgres URL, or Docker. */
export function testTarget(env: Record<string, string | undefined>): TestTarget {
  if (env['DSQL_ENDPOINT']) return { kind: 'dsql', endpoint: env['DSQL_ENDPOINT'] };
  if (env['TEST_DATABASE_URL']) return { kind: 'url', url: env['TEST_DATABASE_URL'] };
  return { kind: 'container' };
}

/**
 * How long one test may take. On DSQL every statement crosses the network, from whichever region
 * the CI runner is in: the same test has taken three times as long from the west coast (#154).
 */
export function testTimeoutMs(env: Record<string, string | undefined>): number {
  return testTarget(env).kind === 'dsql' ? 180_000 : 60_000;
}
