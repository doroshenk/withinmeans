import { describe, expect, it, vi } from 'vitest';
import { clusterToSweep, createFileDatabase, provideRunServer } from './server.js';

const SERVER = 'postgres://test:test@localhost:5555/test';

function fakeStart() {
  const stop = vi.fn(async () => undefined);
  const start = vi.fn(async () => ({ url: SERVER, stop }));
  return { start, stop, provide: vi.fn() };
}

describe('#152: one Postgres server for a test run', () => {
  it('#152: starts one server, gives its URL to the test files, and stops it at the end', async () => {
    const { start, stop, provide } = fakeStart();

    const teardown = await provideRunServer({}, provide, start);

    expect(start).toHaveBeenCalledTimes(1);
    expect(provide).toHaveBeenCalledWith('postgresServerUrl', SERVER);
    expect(stop).not.toHaveBeenCalled();
    await teardown?.();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it.each(['DSQL_ENDPOINT', 'TEST_DATABASE_URL'])(
    '#152: starts none when %s says where to run',
    async (name) => {
      const { start, provide } = fakeStart();

      expect(await provideRunServer({ [name]: 'elsewhere' }, provide, start)).toBeUndefined();
      expect(start).not.toHaveBeenCalled();
      expect(provide).not.toHaveBeenCalled();
    },
  );

  it('#152: only the db project sweeps the DSQL cluster, as before the api project had a setup', () => {
    const env = { DSQL_ENDPOINT: 'cluster' };

    expect(clusterToSweep(env, 'db')).toBe('cluster');
    // An api run must not drop the schemas of a conformance run that is under way.
    expect(clusterToSweep(env, 'api')).toBeUndefined();
    expect(clusterToSweep({}, 'db')).toBeUndefined();
  });

  it('#152: each test file gets a database of its own, so a sweep cannot reach another file', async () => {
    const execute = vi.fn(async (_url: string, _statement: string) => undefined);

    const first = new URL(await createFileDatabase(SERVER, execute));
    const second = new URL(await createFileDatabase(SERVER, execute));

    const name = first.pathname.slice(1);
    expect(name).toMatch(/^f_[0-9a-f]{32}$/);
    expect(second.pathname).not.toBe(first.pathname);
    expect(execute).toHaveBeenNthCalledWith(1, SERVER, `CREATE DATABASE ${name}`);
    // Same server and login: only the database differs.
    expect(first.href.replace(name, 'test')).toBe(SERVER);
  });
});
