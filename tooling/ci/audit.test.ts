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
    const lines = read('pnpm-workspace.yaml').split('\n');
    const start = lines.findIndex((l) => /^overrides:\s*$/.test(l));
    if (start < 0) return;
    let comment = '';
    for (const line of lines.slice(start + 1)) {
      if (/^\S/.test(line)) break;
      if (/^\s+#/.test(line)) comment += line;
      else if (line.trim() !== '') {
        expect(
          comment,
          `override "${line.trim()}" needs a comment naming its GHSA advisory`,
        ).toMatch(/GHSA-\w{4}-\w{4}-\w{4}/);
        comment = '';
      }
    }
  });
});
