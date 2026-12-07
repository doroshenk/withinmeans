import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const packages = fileURLToPath(new URL('../../packages', import.meta.url));

const usesTestDb = (pkg: string): boolean =>
  readdirSync(`${packages}/${pkg}/src`, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.test.ts') || f.endsWith('.test.tsx'))
    .some((f) => readFileSync(`${packages}/${pkg}/src/${f}`, 'utf8').includes('createTestDb('));

describe('#152: tests share one Postgres server per project', () => {
  it('#152: every package whose tests need a database starts the shared server', () => {
    const needing = readdirSync(packages)
      .filter((pkg) => existsSync(`${packages}/${pkg}/src`))
      .filter(usesTestDb);

    expect(needing).toEqual(['api', 'db']);
    for (const pkg of needing) {
      const config = readFileSync(`${packages}/${pkg}/vitest.config.ts`, 'utf8');
      expect(config, pkg).toMatch(/globalSetup: \['[./a-z]*src\/testing\/globalSetup\.ts'\]/);
    }
  });
});
