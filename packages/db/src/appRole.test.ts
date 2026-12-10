import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { APP_ROLE, ensureAppRole, iamGrantStatements } from './appRole.js';
import { createTestDb, type TestDb } from './testing/harness.js';

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t.destroy();
});

const API = 'arn:aws:iam::111111111111:role/DataStack-dev-ApiFunctionRole1234-ABCD';
const EXPORT = 'arn:aws:iam::111111111111:role/DataStack-dev-ExportFunctionRole5678-EFGH';

describe('H-05: the app database role', () => {
  it('H-05: exists and can log in; creating it again changes nothing', async () => {
    await ensureAppRole(t.db);
    expect(await ensureAppRole(t.db)).toBe(false);
    const { rows } = await sql<{ rolcanlogin: boolean }>`
      SELECT rolcanlogin FROM pg_roles WHERE rolname = ${APP_ROLE}`.execute(t.db);
    expect(rows).toEqual([{ rolcanlogin: true }]);
  });

  it("H-05: may use the public schema, where the app's tables live (no grant: DSQL refuses one)", async () => {
    const { rows } = await sql<{ usage: boolean }>`
      SELECT has_schema_privilege(${APP_ROLE}, 'public', 'USAGE') AS usage`.execute(t.db);
    expect(rows).toEqual([{ usage: true }]);
  });

  it('H-05: may read and write every table of the app, and not the migration record', async () => {
    // has_table_privilege with a list is true when ANY is held, so each privilege is checked alone.
    const { rows } = await sql<{ table_name: string; granted: boolean; any: boolean }>`
      SELECT table_name,
             has_table_privilege(${APP_ROLE}, quote_ident(table_schema) || '.' || quote_ident(table_name), 'SELECT')
             AND has_table_privilege(${APP_ROLE}, quote_ident(table_schema) || '.' || quote_ident(table_name), 'INSERT')
             AND has_table_privilege(${APP_ROLE}, quote_ident(table_schema) || '.' || quote_ident(table_name), 'UPDATE')
             AND has_table_privilege(${APP_ROLE}, quote_ident(table_schema) || '.' || quote_ident(table_name), 'DELETE')
               AS granted,
             has_table_privilege(${APP_ROLE}, quote_ident(table_schema) || '.' || quote_ident(table_name),
                                 'SELECT,INSERT,UPDATE,DELETE') AS any
      FROM information_schema.tables
      WHERE table_schema = ${t.schema} AND table_type = 'BASE TABLE'
      ORDER BY table_name`.execute(t.db);
    expect(rows.length).toBeGreaterThan(20);
    const missing = rows.filter((r) => r.table_name !== 'schema_migrations' && !r.granted);
    expect(missing.map((r) => r.table_name)).toEqual([]);
    expect(rows.find((r) => r.table_name === 'schema_migrations')?.any).toBe(false);
  });

  it('H-05: connected as the app role, reads and writes work and DDL is refused', async () => {
    const app = t.openAsApp();
    try {
      const inserted = await app
        .insertInto('households')
        .values({
          name: 'Role test',
          mode: 'solo',
          timezone: 'America/Chicago',
          first_month: '2026-11',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const read = await app
        .selectFrom('households')
        .select('name')
        .where('id', '=', inserted.id)
        .executeTakeFirst();
      expect(read?.name).toBe('Role test');
      await app.deleteFrom('households').where('id', '=', inserted.id).execute();

      await expect(sql.raw('DROP TABLE households').execute(app)).rejects.toThrow();
      await expect(sql.raw('CREATE TABLE role_test (id uuid)').execute(app)).rejects.toThrow();
      await expect(
        sql.raw('ALTER TABLE households ADD COLUMN x text').execute(app),
      ).rejects.toThrow();
      await expect(sql.raw('DELETE FROM schema_migrations').execute(app)).rejects.toThrow();
    } finally {
      await app.destroy();
    }
    // Still there.
    await sql.raw('SELECT count(*) FROM households').execute(t.db);
  });
});

describe('H-05: mapping IAM roles to the app role (DSQL)', () => {
  it('H-05: grants each role not mapped yet, once', () => {
    expect(iamGrantStatements([API], [API, EXPORT, EXPORT])).toEqual([
      `AWS IAM GRANT ${APP_ROLE} TO '${EXPORT}'`,
    ]);
    expect(iamGrantStatements([API, EXPORT], [API, EXPORT])).toEqual([]);
  });

  it('H-05: refuses anything that is not an IAM role ARN', () => {
    expect(() =>
      iamGrantStatements([], ["arn:aws:iam::111111111111:role/x'; DROP TABLE y; --"]),
    ).toThrow(/IAM role ARN/);
    expect(() => iamGrantStatements([], ['arn:aws:sts::111111111111:assumed-role/x/y'])).toThrow(
      /IAM role ARN/,
    );
  });
});
