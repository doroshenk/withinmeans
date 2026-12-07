import { describe, expect, it } from 'vitest';
import { testTarget, testTimeoutMs } from './target.js';

describe('P0-07: conformance run target', () => {
  it('P0-07: DSQL_ENDPOINT points the repository suite at the real cluster', () => {
    expect(testTarget({ DSQL_ENDPOINT: 'abc.dsql.us-east-2.on.aws' })).toEqual({
      kind: 'dsql',
      endpoint: 'abc.dsql.us-east-2.on.aws',
    });
  });

  it('P0-07: DSQL_ENDPOINT wins over TEST_DATABASE_URL', () => {
    expect(testTarget({ DSQL_ENDPOINT: 'e', TEST_DATABASE_URL: 'postgres://x' }).kind).toBe('dsql');
  });

  it('P0-07: TEST_DATABASE_URL is used as before (CI service container)', () => {
    expect(testTarget({ TEST_DATABASE_URL: 'postgres://x' })).toEqual({
      kind: 'url',
      url: 'postgres://x',
    });
  });

  it('P0-07: default is a Testcontainers Postgres', () => {
    expect(testTarget({})).toEqual({ kind: 'container' });
    expect(testTarget({ DSQL_ENDPOINT: '' })).toEqual({ kind: 'container' });
  });
});

describe('#154: how long a test may take', () => {
  it('#154: 60 s on Postgres, in Docker or at a URL', () => {
    expect(testTimeoutMs({})).toBe(60_000);
    expect(testTimeoutMs({ TEST_DATABASE_URL: 'postgres://x' })).toBe(60_000);
  });

  it('#154: three times as long on DSQL, where every statement crosses the network', () => {
    expect(testTimeoutMs({ DSQL_ENDPOINT: 'abc.dsql.us-east-2.on.aws' })).toBe(180_000);
  });
});
