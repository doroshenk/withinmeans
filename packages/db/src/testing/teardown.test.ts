import { readFileSync } from 'node:fs';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestDb, type TestDb } from './harness.js';
import { sweepTestSchemas } from './sweep.js';
import {
  dropTestSchema,
  SHARED_HOOK_BUDGET_MS,
  TEARDOWN_BUDGET_MS,
  type TeardownLog,
} from './teardown.js';

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  // Clears anything a failed test left; this folder runs one file at a time.
  await sweepTestSchemas(t.db, [t.schema]);
  await t.destroy();
});

function recorder() {
  const info: string[] = [];
  const warn: string[] = [];
  const log: TeardownLog = {
    info: (line) => void info.push(line),
    warn: (line) => void warn.push(line),
  };
  return { log, info, warn };
}

type Run = () => Promise<unknown>;

/** Hands every statement of `own` matching `pattern` to `instead`, which may or may not run it. */
function intercept(own: TestDb, pattern: RegExp, instead: (run: Run) => Promise<unknown>) {
  const seen = { matched: 0, statements: [] as string[] };
  const executor = own.db.getExecutor();
  const wrapped = new Proxy(executor, {
    get(target, prop) {
      const value = Reflect.get(target, prop) as unknown;
      if (typeof value !== 'function') return value;
      if (prop !== 'executeQuery') return (value as () => unknown).bind(target);
      return (compiled: { sql: string }, ...rest: unknown[]) => {
        const run: Run = () =>
          (value as (...a: unknown[]) => Promise<unknown>).apply(target, [compiled, ...rest]);
        seen.statements.push(compiled.sql);
        if (!pattern.test(compiled.sql)) return run();
        seen.matched += 1;
        return instead(run);
      };
    },
  });
  vi.spyOn(own.db, 'getExecutor').mockReturnValue(wrapped);
  return seen;
}

const failure = (code: string) =>
  Object.assign(new Error('a message that must not be logged'), { code });
const never = () => new Promise<never>(() => undefined);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const exists = async (schema: string): Promise<boolean> =>
  (await sql`SELECT 1 FROM information_schema.schemata WHERE schema_name = ${schema}`.execute(t.db))
    .rows.length > 0;

const tablesOf = async (schema: string): Promise<string[]> =>
  (
    await sql<{
      table_name: string;
    }>`SELECT table_name FROM information_schema.tables WHERE table_schema = ${schema}`.execute(
      t.db,
    )
  ).rows.map((r) => r.table_name);

/** Long enough for DSQL to list the tables, short enough for a test. */
const SHORT = { budgetMs: 4_000, heartbeatMs: 500 };

describe('conformance teardown: what it logs', () => {
  it('reports how long each drop took and how many retries it needed', async () => {
    const own = await createTestDb();
    const tables = await tablesOf(own.schema);
    const { log, info, warn } = recorder();

    await own.destroy({ log, logEveryDrop: true });

    for (const table of tables) {
      expect(info.join('\n')).toMatch(
        new RegExp(
          `${own.schema}: DROP TABLE "${own.schema}"\\."${table}" took \\d+ ms, \\d+ retr`,
        ),
      );
    }
    expect(info.join('\n')).toMatch(
      new RegExp(`DROP SCHEMA "${own.schema}" took \\d+ ms, \\d+ retr`),
    );
    expect(warn).toEqual([]);
    expect(await exists(own.schema)).toBe(false);
  });

  it('reports a retried drop even when not every drop is reported, and no error message', async () => {
    const own = await createTestDb();
    let conflicts = 1;
    intercept(own, /^DROP SCHEMA/, (run) =>
      conflicts-- > 0 ? Promise.reject(failure('OC001')) : run(),
    );
    const { log, info } = recorder();

    await own.destroy({ log, logEveryDrop: false });

    expect(info.join('\n')).toMatch(/DROP SCHEMA .* took \d+ ms, [1-9]\d* retr.*OC001/);
    expect(info.join('\n')).not.toContain('must not be logged');
  });
});

describe('conformance teardown: its time budget', () => {
  it('gives a slow teardown most of the hook timeout, and still ends well inside it', () => {
    for (const config of ['../../vitest.config.ts', '../../../api/vitest.config.ts']) {
      const text = readFileSync(new URL(config, import.meta.url), 'utf8');
      const hookTimeout = Number(/hookTimeout: ([\d_]+)/.exec(text)?.[1]?.replaceAll('_', ''));
      // Healthy files on DSQL spend up to 50 s and more outside their tests.
      expect(TEARDOWN_BUDGET_MS).toBeGreaterThanOrEqual(90_000);
      expect(TEARDOWN_BUDGET_MS).toBeLessThanOrEqual(hookTimeout - 30_000);
      // A hook that destroys three schemas gives each this much.
      expect(SHARED_HOOK_BUDGET_MS * 3).toBeLessThan(hookTimeout);
    }
  });

  it('a statement that never returns is reported, then the schema is left for the sweep', async () => {
    const own = await createTestDb();
    intercept(own, /^DROP TABLE/, never);
    const { log, info, warn } = recorder();

    await expect(own.destroy({ ...SHORT, log })).resolves.toBeUndefined();

    expect(info.join('\n')).toMatch(/DROP TABLE .* still running after \d+ ms, 0 retries/);
    expect(warn).toHaveLength(1);
    expect(warn[0]).toContain(own.schema);
    expect(warn[0]).toMatch(/stuck on DROP TABLE "t_[0-9a-f]{32}"\."\w+"/);
    expect(warn[0]).toContain('0 retries');
    expect(warn[0]).toContain('sweep');
    expect(await exists(own.schema)).toBe(true);
    // Nothing keeps reporting once it has given up.
    const lines = info.length;
    await pause(SHORT.heartbeatMs * 3);
    expect(info).toHaveLength(lines);
    expect(await sweepTestSchemas(t.db, [t.schema])).toContain(own.schema);
  });

  it('endless conflicts are counted, and stop when the budget runs out', async () => {
    const own = await createTestDb();
    const seen = intercept(own, /^DROP TABLE/, () => Promise.reject(failure('OC001')));
    const { log, warn } = recorder();

    await own.destroy({ ...SHORT, log });

    expect(warn).toHaveLength(1);
    expect(warn[0]).toMatch(/stuck on DROP TABLE .*[1-9]\d* retries.*OC001/);
    const tries = seen.matched;
    // Longer than any pause between two tries.
    await pause(2_500);
    expect(seen.matched).toBe(tries);
  });

  it('#154: conflicts that outlast every retry leave the schema for the sweep, not a failed hook', async () => {
    const own = await createTestDb();
    const { log, warn } = recorder();
    // What `runTestDdl` throws when all its tries conflicted, well inside the time budget.
    const exhausted = () => Promise.reject(failure('OC001'));

    await expect(dropTestSchema(own.db, own.schema, exhausted, { log })).resolves.toBeUndefined();

    expect(warn.join('\n')).toMatch(/gave up.*conflict.*OC001.*sweep/s);
    expect(warn.join('\n')).not.toContain('must not be logged');
    expect(await exists(own.schema)).toBe(true);
    expect(await sweepTestSchemas(t.db, [t.schema])).toContain(own.schema);
  });

  it('starts no further statement when the stuck one returns after all', async () => {
    const own = await createTestDb();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const seen = intercept(own, /^DROP TABLE/, () => held.then(() => ({ rows: [] })));
    const { log } = recorder();

    await own.destroy({ ...SHORT, log });
    const sent = seen.statements.length;
    release();
    await pause(500);

    expect(seen.statements).toHaveLength(sent);
  });

  it('any other teardown error still fails', async () => {
    const own = await createTestDb();
    intercept(own, /^DROP SCHEMA/, () => Promise.reject(failure('42501')));
    const { log, warn } = recorder();

    await expect(own.destroy({ log })).rejects.toMatchObject({ code: '42501' });

    expect(warn.join('\n')).toMatch(/DROP SCHEMA .* failed after \d+ ms, 0 retries.*42501/);
    expect(warn.join('\n')).not.toContain('must not be logged');
    await own.db.destroy();
  });
});
