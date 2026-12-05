import { sql } from 'kysely';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { runDdl } from '../ddl.js';
import { createTestDb, type TestDb } from './harness.js';
import { sweepTestSchemas } from './sweep.js';
import { SHARED_HOOK_BUDGET_MS } from './teardown.js';

const made: TestDb[] = [];
afterAll(async () => {
  // One at a time: concurrent DROPs on DSQL conflict on the catalog (OC001).
  for (const t of made) await t.destroy({ budgetMs: SHARED_HOOK_BUDGET_MS });
});

const schemas = async (t: TestDb): Promise<string[]> =>
  (
    await sql<{ schema_name: string }>`SELECT schema_name FROM information_schema.schemata`.execute(
      t.db,
    )
  ).rows.map((r) => r.schema_name);

describe('P0-07: sweeping leftover test schemas (DSQL allows only 10 schemas)', () => {
  it('P0-07: drops leftover t_<32 hex> schemas with their tables, and nothing else', async () => {
    const host = await createTestDb();
    made.push(host);
    const leftover = `t_${'a'.repeat(32)}`;
    const keep = 'keep_me';
    await runDdl(host.db, `CREATE SCHEMA ${leftover}`);
    await runDdl(host.db, `CREATE TABLE ${leftover}.x (id int)`);
    await runDdl(host.db, `CREATE TABLE ${leftover}.y (id int)`);
    await runDdl(host.db, `CREATE SCHEMA ${keep}`);
    try {
      const dropped = await sweepTestSchemas(host.db, [host.schema]);
      expect(dropped).toContain(leftover);
      const left = await schemas(host);
      expect(left).not.toContain(leftover);
      expect(left).toContain(keep); // not a test schema name
      expect(left).toContain(host.schema); // listed in `keep`, so a live schema is never swept
    } finally {
      await runDdl(host.db, `DROP SCHEMA ${keep}`);
    }
  });

  it('copes with a drop that commits after it listed the tables (an abandoned teardown)', async () => {
    const host = await createTestDb();
    made.push(host);
    const leftover = `t_${'b'.repeat(32)}`;
    await runDdl(host.db, `CREATE SCHEMA ${leftover}`);
    await runDdl(host.db, `CREATE TABLE ${leftover}.late (id int)`);
    const executor = host.db.getExecutor();
    const wrapped = new Proxy(executor, {
      get(target, prop) {
        const value = Reflect.get(target, prop) as unknown;
        if (typeof value !== 'function') return value;
        if (prop !== 'executeQuery') return (value as () => unknown).bind(target);
        return async (compiled: { sql: string }, ...rest: unknown[]) => {
          const run = value as (...a: unknown[]) => Promise<unknown>;
          // The table goes just before the sweep's own drop of it arrives.
          if (/^DROP TABLE .*late/.test(compiled.sql)) {
            await run.apply(target, [compiled, ...rest]);
          }
          return run.apply(target, [compiled, ...rest]);
        };
      },
    });
    const spy = vi.spyOn(host.db, 'getExecutor').mockReturnValue(wrapped);

    try {
      await expect(
        sweepTestSchemas(
          host.db,
          made.map((m) => m.schema),
        ),
      ).resolves.toEqual([leftover]);
    } finally {
      spy.mockRestore();
    }
    expect(await schemas(host)).not.toContain(leftover);
  });

  it('P0-07: returns nothing when there is nothing to sweep', async () => {
    const host = await createTestDb();
    made.push(host);
    expect(
      await sweepTestSchemas(
        host.db,
        made.map((m) => m.schema),
      ),
    ).toEqual([]);
  });
});
