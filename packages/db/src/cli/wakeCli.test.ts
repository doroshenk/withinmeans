import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../db.js';
import { runWakeCli, type WakeCliDeps } from './wakeCli.js';

function deps(overrides: Partial<WakeCliDeps> = {}) {
  const destroy = vi.fn().mockResolvedValue(undefined);
  const db = { destroy } as unknown as Database;
  const d = {
    lookupEndpoint: vi.fn().mockResolvedValue('abc.dsql.us-east-2.on.aws'),
    connect: vi.fn().mockReturnValue(db),
    ping: vi.fn().mockResolvedValue(undefined),
    log: vi.fn(),
    env: {},
    ...overrides,
  } satisfies WakeCliDeps;
  return { d, destroy, db };
}

describe('P2-16: pnpm wake --stage', () => {
  it('P2-16: --stage dev looks up DataStack-dev, runs one query, and closes the connection', async () => {
    const { d, destroy, db } = deps();

    await runWakeCli(['--stage', 'dev'], d);

    expect(d.lookupEndpoint).toHaveBeenCalledWith('DataStack-dev');
    expect(d.connect).toHaveBeenCalledWith('abc.dsql.us-east-2.on.aws');
    expect(d.ping).toHaveBeenCalledExactlyOnceWith(db);
    expect(destroy).toHaveBeenCalledOnce();
    expect(d.log).toHaveBeenCalledWith(expect.stringContaining('dev'));
  });

  it('P2-16: fails when the cluster cannot be reached, and still closes the connection', async () => {
    const { d, destroy } = deps({ ping: vi.fn().mockRejectedValue(new Error('unreachable')) });

    await expect(runWakeCli(['--stage', 'dev'], d)).rejects.toThrow('unreachable');
    expect(destroy).toHaveBeenCalledOnce();
    expect(d.log).not.toHaveBeenCalled();
  });

  it('P2-16: fails when the cluster endpoint cannot be found, before connecting', async () => {
    const { d } = deps({ lookupEndpoint: vi.fn().mockRejectedValue(new Error('no stack')) });

    await expect(runWakeCli(['--stage', 'dev'], d)).rejects.toThrow('no stack');
    expect(d.connect).not.toHaveBeenCalled();
  });

  it('P2-16: requires --stage', async () => {
    const { d } = deps();

    await expect(runWakeCli([], d)).rejects.toThrow(/--stage/);
    await expect(runWakeCli(['--stage'], d)).rejects.toThrow(/--stage/);
    expect(d.connect).not.toHaveBeenCalled();
  });

  it('P2-16: rejects an unknown stage', async () => {
    const { d } = deps();

    await expect(runWakeCli(['--stage', 'staging'], d)).rejects.toThrow(/stage/);
    expect(d.connect).not.toHaveBeenCalled();
  });
});

describe('P2-16: pnpm wake --stage prod follows the same rule as the migration', () => {
  const tagRun = { GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/tags/v0.2.1' };

  it('P2-16: wakes prod when run by GitHub Actions on a v* tag', async () => {
    const { d } = deps({ env: tagRun });

    await runWakeCli(['--stage', 'prod'], d);

    expect(d.lookupEndpoint).toHaveBeenCalledWith('DataStack-prod');
    expect(d.ping).toHaveBeenCalledOnce();
  });

  it.each([
    ['a laptop', {}],
    ['GitHub Actions on main', { GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/main' }],
    ['a laptop faking only the ref', { GITHUB_REF: 'refs/tags/v1.0.0' }],
  ])('P2-16: refuses prod from %s', async (_name, env) => {
    const { d } = deps({ env });

    await expect(runWakeCli(['--stage', 'prod'], d)).rejects.toThrow(/prod/);
    expect(d.lookupEndpoint).not.toHaveBeenCalled();
  });
});
