import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const path = fileURLToPath(new URL('../../.github/dependabot.yml', import.meta.url));

interface Update {
  'package-ecosystem': string;
  directory?: string;
  schedule?: { interval?: string };
  groups?: Record<string, { 'update-types'?: string[] }>;
  ignore?: { 'dependency-name': string; 'update-types'?: string[] }[];
}

function updates(): Update[] {
  expect(existsSync(path), '.github/dependabot.yml must exist').toBe(true);
  const config = parse(readFileSync(path, 'utf8')) as { version: number; updates: Update[] };
  expect(config.version).toBe(2);
  return config.updates;
}

const forEcosystem = (ecosystem: string): Update => {
  const found = updates().find((u) => u['package-ecosystem'] === ecosystem);
  expect(found, `an update entry for ${ecosystem}`).toBeDefined();
  return found as Update;
};

describe('H-03: Dependabot keeps dependencies and actions current', () => {
  it.each(['npm', 'github-actions'])('checks %s weekly, from the repo root', (ecosystem) => {
    const update = forEcosystem(ecosystem);

    expect(update.directory).toBe('/');
    expect(update.schedule?.interval).toBe('weekly');
  });

  it.each(['npm', 'github-actions'])(
    'groups minor and patch updates for %s into one pull request',
    (ecosystem) => {
      const groups = Object.values(forEcosystem(ecosystem).groups ?? {});

      expect(
        groups.some((g) => ['minor', 'patch'].every((type) => g['update-types']?.includes(type))),
      ).toBe(true);
    },
  );

  it('never proposes a TypeScript major: it moves with typescript-eslint, by hand (CLAUDE.md)', () => {
    expect(forEcosystem('npm').ignore).toContainEqual({
      'dependency-name': 'typescript',
      'update-types': ['version-update:semver-major'],
    });
  });
});
