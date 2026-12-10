import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';
import { prepareAppRole } from '../appRole.js';
import { createDsqlDb } from '../dsql.js';
import { clusterToSweep, provideRunServer, type PostgresServer } from './server.js';
import { sweepTestSchemas } from './sweep.js';

/**
 * Throwaway data, so nothing is flushed to disk (that only matters if the server crashes). One
 * server serves every test file at once, so it takes more than the default 100 connections.
 */
const SERVER_COMMAND = [
  'postgres',
  ...['max_connections=300', 'fsync=off', 'synchronous_commit=off', 'full_page_writes=off'].flatMap(
    (setting) => ['-c', setting],
  ),
];

async function startContainer(): Promise<PostgresServer> {
  const container = await new PostgreSqlContainer('postgres:16-alpine')
    .withCommand(SERVER_COMMAND)
    .start();
  return {
    url: container.getConnectionUri(),
    stop: async () => {
      await container.stop();
    },
  };
}

/**
 * Before the conformance run only: clear schemas a crashed earlier run left on the dev cluster, and
 * (H-05) let the run's own IAM role connect as the app role, which the suite tests.
 */
async function sweepCluster(endpoint: string, appRolePrincipal: string | undefined): Promise<void> {
  const db = createDsqlDb(endpoint);
  try {
    if (appRolePrincipal) await prepareAppRole(db, [appRolePrincipal]);
    const dropped = await sweepTestSchemas(db);
    if (dropped.length > 0) console.log(`Swept ${dropped.length} leftover test schema(s)`);
  } finally {
    await db.destroy();
  }
}

export default async function setup(
  project: TestProject,
): Promise<(() => Promise<void>) | undefined> {
  const endpoint = clusterToSweep(process.env, project.name);
  if (endpoint) await sweepCluster(endpoint, process.env['DSQL_APP_ROLE_PRINCIPAL']);
  return provideRunServer(process.env, (key, url) => project.provide(key, url), startContainer);
}
