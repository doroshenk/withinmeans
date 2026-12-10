import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = fileURLToPath(new URL('../..', import.meta.url));

function read(path: string): string {
  const full = `${root}/${path}`;
  expect(existsSync(full), `${path} must exist`).toBe(true);
  return readFileSync(full, 'utf8');
}

interface Step {
  name?: string;
  run?: string;
  uses?: string;
  if?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
  'continue-on-error'?: unknown;
}
interface Job {
  uses?: string;
  'continue-on-error'?: unknown;
  'timeout-minutes'?: number;
  with?: Record<string, unknown>;
  secrets?: unknown;
  permissions?: Record<string, string>;
  steps?: Step[];
}
interface Workflow {
  on: Record<string, unknown>;
  permissions?: Record<string, string>;
  concurrency?: { group?: string; 'cancel-in-progress'?: unknown };
  jobs: Record<string, Job>;
}

const load = (file: string): Workflow => parse(read(`.github/workflows/${file}`)) as Workflow;
const steps = (file: string): Step[] =>
  Object.values(load(file).jobs).flatMap((j) => j.steps ?? []);
/** Index of the first step whose command (or action) contains `text`; fails if there is none. */
function at(file: string, text: string): number {
  const i = steps(file).findIndex((s) => `${s.run ?? ''}${s.uses ?? ''}`.includes(text));
  expect(i, `a step containing "${text}" in ${file}`).toBeGreaterThanOrEqual(0);
  return i;
}

describe('P0-13: deploy-dev.yml (merge to main deploys dev)', () => {
  const file = 'deploy-dev.yml';

  it('P0-13: runs on pushes to main only, never on pull requests or tags', () => {
    const on = load(file).on as { push?: { branches?: string[]; tags?: string[] } };
    expect(on).not.toHaveProperty('pull_request');
    expect(on.push?.branches).toEqual(['main']);
    expect(on.push?.tags).toBeUndefined();
  });

  it('P0-13: calls the shared deploy workflow for stage dev with the repo secrets', () => {
    const job = Object.values(load(file).jobs)[0];
    expect(job?.uses).toBe('./.github/workflows/deploy.yml');
    expect(job?.with).toMatchObject({ stage: 'dev' });
    expect(job?.secrets).toBe('inherit');
    expect(job?.permissions).toMatchObject({ 'id-token': 'write', contents: 'read' });
  });
});

describe('P0-13: deploy-prod.yml (a v* tag deploys prod)', () => {
  const file = 'deploy-prod.yml';

  it('P0-13: runs on v* tags only', () => {
    const on = load(file).on as { push?: { branches?: string[]; tags?: string[] } };
    expect(on).not.toHaveProperty('pull_request');
    expect(on.push?.tags).toEqual(['v*']);
    expect(on.push?.branches).toBeUndefined();
  });

  it('P0-13: calls the shared deploy workflow for stage prod with the repo secrets', () => {
    const jobs = Object.values(load(file).jobs);
    const caller = jobs.find((j) => j.uses !== undefined);
    expect(caller?.uses).toBe('./.github/workflows/deploy.yml');
    expect(caller?.with).toMatchObject({ stage: 'prod' });
    expect(caller?.secrets).toBe('inherit');
    expect(caller?.permissions).toMatchObject({ 'id-token': 'write', contents: 'read' });
  });

  it('P0-13: refuses a tag that is not on main, before anything is deployed', () => {
    const jobs = load(file).jobs;
    const guard = Object.entries(jobs).find(([, j]) => j.uses === undefined);
    expect(guard, 'a guard job').toBeDefined();
    const script = (guard?.[1].steps ?? []).map((s) => s.run ?? '').join('\n');
    expect(script).toMatch(/merge-base --is-ancestor/);
    expect(script).toMatch(/origin\/main/);
    const caller = Object.values(jobs).find((j) => j.uses !== undefined) as
      (Job & { needs?: string | string[] }) | undefined;
    expect([caller?.needs ?? []].flat()).toContain(guard?.[0]);
  });
});

describe('P0-13: deploy.yml (shared by both stages)', () => {
  const file = 'deploy.yml';
  const text = (): string => read(`.github/workflows/${file}`);

  it('P0-13: is reusable and takes the stage as an input', () => {
    const on = load(file).on as { workflow_call?: { inputs?: { stage?: { required?: boolean } } } };
    expect(on.workflow_call?.inputs?.stage?.required).toBe(true);
  });

  it('P0-13: authenticates with OIDC only; no stored AWS keys', () => {
    expect(text()).toContain('id-token: write');
    expect(text()).toContain('aws-actions/configure-aws-credentials');
    expect(text()).not.toMatch(/AWS_SECRET_ACCESS_KEY|AWS_ACCESS_KEY_ID/);
  });

  it('H-06: assumes the prod deploy role for prod and the dev deploy role for dev', () => {
    const creds = steps(file).filter((s) =>
      (s.uses ?? '').startsWith('aws-actions/configure-aws-credentials'),
    );
    expect(creds).toHaveLength(1);
    expect(creds[0]?.with?.['role-to-assume']).toBe(
      "${{ inputs.stage == 'prod' && vars.AWS_PROD_DEPLOY_ROLE_ARN || vars.AWS_DEV_DEPLOY_ROLE_ARN }}",
    );
  });

  it('H-06: stops with a clear message before signing in if the stage has no role variable', () => {
    const all = steps(file);
    const guard = all.findIndex((s) => (s.run ?? '').includes('AWS_PROD_DEPLOY_ROLE_ARN'));
    const creds = all.findIndex((s) =>
      (s.uses ?? '').startsWith('aws-actions/configure-aws-credentials'),
    );
    expect(guard).toBeGreaterThanOrEqual(0);
    expect(guard).toBeLessThan(creds);
    expect(all[guard]?.run).toContain('AWS_DEV_DEPLOY_ROLE_ARN');
    expect(all[guard]?.run).toContain('exit 1');
    // `a && b || c` falls back to c when b is empty: a missing prod variable must not become the
    // dev ARN, or the guard passes and the run fails later with a confusing STS error.
    expect(all[guard]?.env?.['ROLE_ARN']).toBe(
      "${{ inputs.stage == 'prod' && vars.AWS_PROD_DEPLOY_ROLE_ARN || inputs.stage != 'prod' && vars.AWS_DEV_DEPLOY_ROLE_ARN || '' }}",
    );
  });

  it('P0-13: runs one deploy per stage at a time and never cancels one midway', () => {
    const c = load(file).concurrency;
    expect(c?.group).toContain('inputs.stage');
    expect(c?.['cancel-in-progress']).toBe(false);
  });

  it('P0-13: deploys the stacks of the chosen stage only', () => {
    const deploys = steps(file).filter((s) => (s.run ?? '').includes('cdk deploy'));
    expect(deploys.length).toBeGreaterThanOrEqual(2);
    for (const d of deploys) {
      expect(d.run).toContain('--context stage=${{ inputs.stage }}');
      expect(d.run).toContain('--require-approval never');
    }
    expect(text()).not.toMatch(/DataStack-(dev|prod)\b/);
  });

  it("P1-14: deploys the stage's scheduled jobs (H-05: after the migrations)", () => {
    const jobs = at(file, 'JobsStack-${{ inputs.stage }}');
    expect(steps(file)[jobs]?.run).toContain('cdk deploy');
    expect(jobs).toBeGreaterThan(at(file, 'pnpm migrate'));
  });

  it('H-05: the database and its access come first; the API and jobs that use them after', () => {
    const first = at(file, 'DataStack-${{ inputs.stage }}');
    const firstRun = steps(file)[first]?.run ?? '';
    expect(firstRun).toContain('cdk deploy');
    expect(firstRun).toContain('AuthStack-${{ inputs.stage }}');
    expect(firstRun).not.toContain('ApiStack-');
    expect(firstRun).not.toContain('JobsStack-');
    const migrate = at(file, 'pnpm migrate');
    expect(migrate).toBeGreaterThan(first);
    expect(at(file, 'scripts/backup-now.sh')).toBeLessThan(migrate);
    const api = at(file, 'ApiStack-${{ inputs.stage }}');
    expect(steps(file)[api]?.run).toContain('cdk deploy');
    expect(steps(file)[api]?.run).toContain('JobsStack-${{ inputs.stage }}');
    expect(api).toBeGreaterThan(migrate);
    expect(at(file, 'WebStack-${{ inputs.stage }}')).toBeGreaterThan(api);
  });

  it('P0-13: builds the web app with the stage Cognito pool before the website stack uploads it', () => {
    const build = at(file, '@withinmeans/web build');
    const buildStep = steps(file)[build];
    expect(buildStep?.run).toMatch(/VITE_USER_POOL_ID/);
    expect(buildStep?.run).toMatch(/VITE_USER_POOL_CLIENT_ID/);
    expect(buildStep?.run).toContain('AuthStack-${{ inputs.stage }}');
    expect(at(file, 'WebStack-${{ inputs.stage }}')).toBeGreaterThan(build);
  });

  it('P0-13: takes an on-demand backup before migrations, for prod only', () => {
    const backup = steps(file)[at(file, 'scripts/backup-now.sh')];
    expect(backup?.run).toContain('backup-now.sh prod');
    expect(backup?.if).toContain("inputs.stage == 'prod'");
    expect(at(file, 'scripts/backup-now.sh')).toBeLessThan(at(file, 'pnpm migrate'));
  });

  it('P0-13: migrates the chosen stage after the deploy, then smoke-tests last', () => {
    const migrate = at(file, 'pnpm migrate');
    expect(steps(file)[migrate]?.run).toContain('pnpm migrate --stage ${{ inputs.stage }}');
    expect(migrate).toBeGreaterThan(at(file, 'cdk deploy'));
    expect(at(file, 'playwright test')).toBeGreaterThan(migrate);
  });

  it('P0-13: the dev smoke test signs in with the dev test user from secrets, at the dev address', () => {
    const smoke = steps(file).find(
      (s) => (s.run ?? '').includes('playwright test') && (s.if ?? '').includes("'dev'"),
    );
    expect(smoke, 'a dev-only smoke step').toBeDefined();
    expect(smoke?.env).toMatchObject({
      SMOKE_EMAIL: '${{ secrets.SMOKE_EMAIL }}',
      SMOKE_PASSWORD: '${{ secrets.SMOKE_PASSWORD }}',
    });
    expect(smoke?.env?.['SMOKE_BASE_URL']).toBe('https://dev.within.doroshenk.com');
    expect(smoke?.run).toContain('e2e/sign-in.spec.ts');
  });

  it('P0-13: the prod smoke test only checks that the site loads; no test user in prod', () => {
    const smoke = steps(file).find(
      (s) => (s.run ?? '').includes('playwright test') && (s.if ?? '').includes("'prod'"),
    );
    expect(smoke, 'a prod-only smoke step').toBeDefined();
    expect(smoke?.env?.['SMOKE_BASE_URL']).toBe('https://within.doroshenk.com');
    expect(smoke?.run).toContain('e2e/loads.spec.ts');
    expect(JSON.stringify(smoke)).not.toContain('SMOKE_PASSWORD');
  });
});

describe('P2-12: a failed backup stops the prod deploy', () => {
  const file = 'deploy.yml';

  it('P2-12: Prod pipeline fails if the pre-migration backup job fails: the failure is not swallowed', () => {
    const backup = steps(file)[at(file, 'scripts/backup-now.sh')];
    // The script's exit code is the step's: nothing after it on the line, and no soft failure.
    expect(backup?.run?.trim()).toBe('scripts/backup-now.sh prod');
    for (const job of Object.values(load(file).jobs)) {
      expect(job['continue-on-error']).toBeUndefined();
    }
    for (const step of steps(file)) expect(step['continue-on-error']).toBeUndefined();
  });

  it('P2-12: Prod pipeline fails if the pre-migration backup job fails: nothing later runs anyway', () => {
    const after = steps(file).slice(at(file, 'scripts/backup-now.sh') + 1);
    for (const step of after) expect(step.if ?? '').not.toMatch(/always|failure|cancelled/);
    expect(steps(file)[at(file, 'pnpm migrate')]?.if).toBeUndefined();
  });
});

describe('P2-16: an idle prod cluster is woken before the backup', () => {
  const file = 'deploy.yml';
  const wake = (): Step | undefined => steps(file)[at(file, 'pnpm wake')];

  it('P2-16: the prod pipeline connects to the cluster before it takes the backup', () => {
    expect(wake()?.run?.trim()).toBe('pnpm wake --stage prod');
    expect(at(file, 'pnpm wake')).toBeLessThan(at(file, 'scripts/backup-now.sh'));
    // After the deploy, so the cluster exists on the very first prod release.
    expect(at(file, 'pnpm wake')).toBeGreaterThan(at(file, 'cdk deploy'));
  });

  it('P2-16: the wake-up step fails the run when the cluster cannot be reached', () => {
    expect(wake()?.['continue-on-error']).toBeUndefined();
    // The command's exit code is the step's: nothing after it on the line.
    expect(wake()?.run).not.toMatch(/\|\||;|&|\|/);
    expect(wake()?.if ?? '').not.toMatch(/always|failure|cancelled/);
    // A failed step stops everything after it, so the backup and the migration never run.
    const after = steps(file).slice(at(file, 'pnpm wake') + 1);
    for (const step of after) expect(step.if ?? '').not.toMatch(/always|failure|cancelled/);
  });

  it('P2-16: the wake-up step does not run for dev', () => {
    expect(wake()?.if).toBe("inputs.stage == 'prod'");
  });
});

describe('P2-12: the deploy job outlasts the backup wait', () => {
  it('P2-12: a stuck backup fails by the script giving up, not by a cancelled run', () => {
    const job = Object.values(load('deploy.yml').jobs)[0];
    // The script waits 60 minutes; the job also installs, builds and deploys.
    expect(job?.['timeout-minutes']).toBeGreaterThanOrEqual(90);
  });
});

describe('P2-12: conformance.yml (the release waits for it to be green)', () => {
  it('P2-12: gives the suite on real DSQL at least 45 minutes (it has outgrown 20)', () => {
    const job = Object.values(load('conformance.yml').jobs)[0];
    expect(job?.['timeout-minutes']).toBeGreaterThanOrEqual(45);
  });

  it('H-05: tells the suite which IAM role it runs as, so it can test connecting as the app role', () => {
    const run = steps('conformance.yml').find((s) => (s.run ?? '').includes('conformance'));
    expect(`${run?.run ?? ''}${JSON.stringify(run?.env ?? {})}`).toContain(
      'DSQL_APP_ROLE_PRINCIPAL',
    );
    expect(JSON.stringify(run?.env ?? {})).toContain('vars.AWS_DEV_DEPLOY_ROLE_ARN');
  });

  it('H-06: runs on the dev database as the dev deploy role', () => {
    const creds = steps('conformance.yml').find((s) =>
      (s.uses ?? '').startsWith('aws-actions/configure-aws-credentials'),
    );
    expect(creds?.with?.['role-to-assume']).toBe('${{ vars.AWS_DEV_DEPLOY_ROLE_ARN }}');
  });
});

describe('H-06: every workflow uses a per-stage deploy role', () => {
  it('H-06: the identity check signs in as the dev deploy role (it runs from main)', () => {
    const creds = steps('aws-identity.yml').find((s) =>
      (s.uses ?? '').startsWith('aws-actions/configure-aws-credentials'),
    );
    expect(creds?.with?.['role-to-assume']).toBe('${{ vars.AWS_DEV_DEPLOY_ROLE_ARN }}');
  });

  it.each([
    'aws-identity.yml',
    'conformance.yml',
    'deploy.yml',
    'deploy-dev.yml',
    'deploy-prod.yml',
  ])('H-06: %s no longer uses the old shared role variable', (file) => {
    expect(read(`.github/workflows/${file}`)).not.toContain('AWS_DEPLOY_ROLE_ARN');
  });
});

describe('P0-13: the Playwright smoke test files', () => {
  it('P0-13: Playwright smoke: sign in with a dev test user and see "Hello" (spec exists)', () => {
    const spec = read('e2e/sign-in.spec.ts');
    expect(spec).toContain('SMOKE_EMAIL');
    expect(spec).toContain('SMOKE_PASSWORD');
    expect(spec).toMatch(/Hello/);
    expect(spec).not.toMatch(/\.skip|\.only|fixme/);
  });

  it('P0-13: failed smoke runs never publish traces (they record the typed password) on a public repo', () => {
    expect(read('playwright.config.ts')).toMatch(/trace:\s*'off'/);
    expect(read('.github/workflows/deploy.yml')).not.toMatch(/upload-artifact|playwright-traces/);
  });

  it('P0-13: stops early when the stage certificate variable is empty (no fallback to the dev one)', () => {
    const check = steps('deploy.yml').findIndex(
      (s) => (s.run ?? '').includes('CERTIFICATE_ARN') && (s.run ?? '').includes('exit 1'),
    );
    expect(check, 'a step that fails on an empty CERTIFICATE_ARN').toBeGreaterThanOrEqual(0);
    expect(check).toBeLessThan(at('deploy.yml', 'cdk deploy'));
  });

  it('P0-13: stops when the web build output is missing, before the website stack is deployed', () => {
    const check = steps('deploy.yml').findIndex((s) =>
      (s.run ?? '').includes('packages/web/dist/index.html'),
    );
    expect(check, 'a step that checks packages/web/dist/index.html').toBeGreaterThanOrEqual(0);
    expect(check).toBeLessThan(at('deploy.yml', 'WebStack-${{ inputs.stage }}'));
  });
});
