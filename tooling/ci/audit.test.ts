import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string) => readFileSync(`${root}/${path}`, 'utf8');

interface Step {
  run?: string;
  'continue-on-error'?: unknown;
}
interface Workflow {
  jobs: Record<string, { steps?: Step[]; 'continue-on-error'?: unknown }>;
}

const AUDIT = 'pnpm audit --prod --audit-level high';

describe('H-12: dependency advisories', () => {
  it('CI runs `pnpm audit --prod --audit-level high` and fails on a finding', () => {
    const checks = (parse(read('.github/workflows/ci.yml')) as Workflow).jobs['checks'];
    const steps = checks?.steps ?? [];
    const install = steps.findIndex((s) => s.run?.trim() === 'pnpm install --frozen-lockfile');
    const audit = steps.findIndex((s) => s.run?.trim() === AUDIT);

    expect(audit, `the checks job must run "${AUDIT}"`).toBeGreaterThan(-1);
    expect(audit, 'after installing').toBeGreaterThan(install);
    // A finding must fail the job: nothing may swallow the exit code.
    expect(steps[audit]?.['continue-on-error']).toBeUndefined();
    expect(checks?.['continue-on-error']).toBeUndefined();
  });

  it('every override in pnpm-workspace.yaml names the advisory it fixes, in a comment above it', () => {
    const text = read('pnpm-workspace.yaml');
    const keys = Object.keys(
      (parse(text) as { overrides?: Record<string, string> }).overrides ?? {},
    );
    const lines = text.split('\n');
    for (const key of keys) {
      const at = lines.findIndex((l) => l.trim().startsWith(`${key}:`));
      expect(at, `override "${key}" must be on its own line`).toBeGreaterThan(-1);
      const comment: string[] = [];
      for (let i = at - 1; i >= 0 && /^\s+#/.test(lines[i] ?? ''); i--)
        comment.push(lines[i] ?? '');
      expect(
        comment.join('\n'),
        `override "${key}" needs a comment naming its GHSA advisory`,
      ).toMatch(/GHSA-\w{4}-\w{4}-\w{4}/);
    }
  });

  it('overrides live only in pnpm-workspace.yaml (where they must name their advisory)', () => {
    const manifest = JSON.parse(read('package.json')) as { pnpm?: { overrides?: unknown } };
    expect(manifest.pnpm?.overrides).toBeUndefined();
  });
});
