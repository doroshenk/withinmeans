import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));

function read(path: string): string {
  const full = `${root}/${path}`;
  expect(existsSync(full), `${path} must exist`).toBe(true);
  return readFileSync(full, 'utf8');
}

interface Ruleset {
  name: string;
  target: string;
  enforcement: string;
  conditions: { ref_name: { include: string[]; exclude: string[] } };
  bypass_actors: { actor_id: number; actor_type: string; bypass_mode: string }[];
  rules: { type: string }[];
}

describe('H-07: the release tag ruleset', () => {
  const ruleset = (): Ruleset => JSON.parse(read('scripts/tag-ruleset.json')) as Ruleset;

  it('H-07: is an active ruleset on tags', () => {
    expect(ruleset().target).toBe('tag');
    expect(ruleset().enforcement).toBe('active');
  });

  it('H-07: restricts creating, moving and deleting the tags', () => {
    const types = ruleset().rules.map((r) => r.type);
    expect(types.sort()).toEqual(['creation', 'deletion', 'update']);
  });

  it('H-07: covers every tag the prod deploy role trusts, with or without a slash', () => {
    // GitHub's `v*` stops at a slash; the role's trust policy (`refs/tags/v*`) does not.
    const { include, exclude } = ruleset().conditions.ref_name;
    expect(include).toEqual(['refs/tags/v*', 'refs/tags/v*/**/*']);
    expect(exclude).toEqual([]);
    expect(read('packages/infra/src/ci-stack.ts')).toContain("['refs/tags/v*']");
  });

  it('H-07: only the repository admin role (the owner) bypasses it', () => {
    // 5 is GitHub's fixed ID for the built-in admin role.
    expect(ruleset().bypass_actors).toEqual([
      { actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'always' },
    ]);
  });

  it('H-07: the script applies that file, updating the ruleset if it already exists', () => {
    const script = read('scripts/protect-tags.sh');
    expect(script).toContain('set -euo pipefail');
    expect(script).toContain('tag-ruleset.json');
    expect(script).toContain('-X POST');
    expect(script).toContain('-X PUT');
  });

  it.each(['docs/runbooks/release.md', 'docs/runbooks/deploy.md'])(
    'H-07: %s names the ruleset, the script that applies it and who bypasses it',
    (path) => {
      const text = read(path);
      expect(text).toContain(`\`${ruleset().name}\``);
      expect(text).toContain('scripts/protect-tags.sh');
      expect(text).toMatch(/admin role/);
    },
  );
});
