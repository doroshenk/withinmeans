import { sql } from 'kysely';
import { createDsqlDb } from '../dsql.js';
import { lookupClusterEndpoint } from './lookupClusterEndpoint.js';
import { runWakeCli } from './wakeCli.js';

await runWakeCli(process.argv.slice(2), {
  lookupEndpoint: lookupClusterEndpoint,
  connect: (endpoint) => createDsqlDb(endpoint),
  // Reads no table and changes nothing.
  ping: async (db) => {
    await sql`select 1`.execute(db);
  },
  log: (line) => console.log(line),
  env: process.env,
});
