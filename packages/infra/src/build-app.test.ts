import type { Stack } from 'aws-cdk-lib';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './build-app.js';

describe('P0-05: buildApp', () => {
  afterEach(() => {
    delete process.env.CDK_DEFAULT_ACCOUNT;
  });

  it('P0-05: defines CiStack in us-east-2 with the signed-in account', () => {
    const stack = buildApp('111111111111', undefined, { bundle: false }).node.findChild(
      'CiStack',
    ) as Stack;
    expect(stack.account).toBe('111111111111');
    expect(stack.region).toBe('us-east-2');
  });

  it('P0-05: the real app trusts GitHub immutable subjects (owner and repo IDs)', () => {
    const assembly = buildApp(undefined, undefined, { bundle: false }).synth();
    const ci = assembly.stacks.find((s) => s.stackName === 'CiStack');
    const json = JSON.stringify(ci?.template);
    expect(json).toContain('repo:doroshenk@26264461/withinmeans@1464146358:ref:refs/heads/main');
    expect(json).toContain('repo:doroshenk@26264461/withinmeans@1464146358:ref:refs/tags/v*');
    expect(json).not.toContain('repo:doroshenk/withinmeans:');
  });

  it('P0-05: still synthesizes without an account (CI has no AWS credentials)', () => {
    const app = buildApp(undefined, undefined, { bundle: false });
    const assembly = app.synth();
    const ci = assembly.stacks.find((s) => s.stackName === 'CiStack');
    expect(JSON.stringify(ci?.template)).toContain('AWS::AccountId');
  });

  it('P0-05: the entry file builds the app from CDK_DEFAULT_ACCOUNT', async () => {
    process.env.CDK_DEFAULT_ACCOUNT = '111111111111';
    await expect(import('./app.js')).resolves.toBeDefined();
  });
});

describe('P0-07: buildApp data stacks', () => {
  const names = (stage?: 'dev' | 'prod'): string[] =>
    buildApp('111111111111', stage, { bundle: false })
      .synth()
      .stacks.map((s) => s.stackName)
      .sort();

  it('P0-07/P0-10: builds every stack per stage plus the CiStack', () => {
    expect(names()).toEqual([
      'ApiStack-dev',
      'ApiStack-prod',
      'AuthStack-dev',
      'AuthStack-prod',
      'CiStack',
      'DataStack-dev',
      'DataStack-prod',
      'EmailStack',
      'JobsStack-dev',
      'JobsStack-prod',
      'WebStack-dev',
      'WebStack-prod',
    ]);
  });

  it('P0-07: the stage selector builds only that stage (cdk --context stage=dev)', () => {
    expect(names('dev')).toEqual([
      'ApiStack-dev',
      'AuthStack-dev',
      'CiStack',
      'DataStack-dev',
      'EmailStack',
      'JobsStack-dev',
      'WebStack-dev',
    ]);
    expect(names('prod')).toEqual([
      'ApiStack-prod',
      'AuthStack-prod',
      'CiStack',
      'DataStack-prod',
      'EmailStack',
      'JobsStack-prod',
      'WebStack-prod',
    ]);
  });

  it('P0-13: both stages let the GitHub deploy role connect to their own database (prod migrates from the tag workflow)', () => {
    const assembly = buildApp('111111111111', undefined, { bundle: false }).synth();
    const json = (name: string): string =>
      JSON.stringify(assembly.stacks.find((s) => s.stackName === name)?.template);
    for (const stack of ['DataStack-dev', 'DataStack-prod']) {
      expect(json(stack)).toContain('dsql:DbConnectAdmin');
      expect(json(stack)).toContain('withinmeans-github-deploy');
    }
  });

  it("H-06: only a stage's own deploy role may reach its database and backups", () => {
    const assembly = buildApp('111111111111', undefined, { bundle: false }).synth();
    const json = (name: string): string =>
      JSON.stringify(assembly.stacks.find((s) => s.stackName === name)?.template);
    for (const [stage, other] of [
      ['dev', 'prod'],
      ['prod', 'dev'],
    ] as const) {
      const data = json(`DataStack-${stage}`);
      expect(data).toContain(`"withinmeans-github-deploy-${stage}"`);
      for (const stack of assembly.stacks.filter((s) => s.stackName.endsWith(`-${stage}`))) {
        const text = JSON.stringify(stack.template);
        expect(text, stack.stackName).not.toContain(`withinmeans-github-deploy-${other}`);
        // The old shared role (removed in H-06b) gets nothing from any stage.
        expect(text, stack.stackName).not.toContain('"withinmeans-github-deploy"');
      }
    }
  });

  it('P0-07: the entry file reads --context stage from CDK_CONTEXT_JSON', async () => {
    const { stageFromContext } = await import('./app.js');
    expect(stageFromContext('{"stage":"dev"}')).toBe('dev');
    expect(stageFromContext('{"stage":"prod"}')).toBe('prod');
    expect(stageFromContext(undefined)).toBeUndefined();
    expect(stageFromContext('{}')).toBeUndefined();
    expect(() => stageFromContext('{"stage":"staging"}')).toThrow(/stage/);
  });

  it('P0-13: uploads the built web app only when its folder is given', () => {
    const has = (webDist?: string): boolean =>
      buildApp('111111111111', 'dev', {
        bundle: false,
        ...(webDist === undefined ? {} : { webDist }),
      })
        .synth()
        .stacks.some((s) => JSON.stringify(s.template).includes('Custom::CDKBucketDeployment'));
    expect(has()).toBe(false);
    expect(has(fileURLToPath(new URL('.', import.meta.url)))).toBe(true);
  });
});

interface PolicyStatementJson {
  Action: string | string[];
  Resource: unknown;
}

/** Every IAM statement in a template, with the roles its policy is attached to. */
function grants(template: Record<string, unknown>): { roles: unknown; actions: string[] }[] {
  const resources = (template as { Resources: Record<string, { Type: string; Properties: never }> })
    .Resources;
  return Object.values(resources)
    .filter((r) => r.Type === 'AWS::IAM::Policy')
    .flatMap((r) => {
      const props = r.Properties as {
        Roles?: unknown;
        PolicyDocument: { Statement: PolicyStatementJson[] };
      };
      return props.PolicyDocument.Statement.map((st) => ({
        roles: props.Roles,
        actions: ([] as string[]).concat(st.Action),
      }));
    });
}

describe.each(['dev', 'prod'] as const)('H-05: the app database role (%s)', (stage) => {
  const assembly = buildApp('111111111111', stage, { bundle: false }).synth();
  const template = (name: string) =>
    assembly.stacks.find((s) => s.stackName === `${name}-${stage}`)?.template as Record<
      string,
      unknown
    >;
  const functionRole = (name: string): unknown => {
    const resources = (
      template(name) as {
        Resources: Record<string, { Type: string; Properties: { Role?: unknown } }>;
      }
    ).Resources;
    return Object.values(resources).find(
      (r) =>
        r.Type === 'AWS::Lambda::Function' &&
        JSON.stringify(r.Properties.Role).includes('Function'),
    )?.Properties.Role;
  };

  it('H-05: the API and export functions have dsql:DbConnect, not dsql:DbConnectAdmin', () => {
    const data = grants(template('DataStack'));
    for (const name of ['ApiFunctionRole', 'ExportFunctionRole']) {
      const own = data.filter((g) => JSON.stringify(g.roles).includes(name));
      expect(
        own.flatMap((g) => g.actions),
        name,
      ).toContain('dsql:DbConnect');
      expect(
        own.flatMap((g) => g.actions),
        name,
      ).not.toContain('dsql:DbConnectAdmin');
    }
    for (const name of ['ApiStack', 'JobsStack']) {
      expect(
        grants(template(name)).flatMap((g) => g.actions),
        name,
      ).not.toContain('dsql:DbConnectAdmin');
    }
  });

  it('H-05: the functions run as the roles the database stack made, so they can be mapped first', () => {
    expect(JSON.stringify(functionRole('ApiStack'))).toContain('ApiFunctionRole');
    expect(JSON.stringify(functionRole('JobsStack'))).toContain('ExportFunctionRole');
    const outputs = Object.keys(
      (template('DataStack') as { Outputs: Record<string, unknown> }).Outputs,
    );
    expect(outputs).toEqual(
      expect.arrayContaining(['ApiFunctionRoleArn', 'ExportFunctionRoleArn']),
    );
  });

  it("H-05: each function role may connect to this stage's cluster only, and do nothing else here", () => {
    const resources = (
      template('DataStack') as {
        Resources: Record<string, { Type: string; Properties: Record<string, unknown> }>;
      }
    ).Resources;
    const clusterId = Object.keys(resources).find(
      (id) => resources[id]?.Type === 'AWS::DSQL::Cluster',
    );
    for (const name of ['ApiFunctionRole', 'ExportFunctionRole']) {
      const statements = Object.values(resources)
        .filter(
          (r) =>
            r.Type === 'AWS::IAM::Policy' && JSON.stringify(r.Properties['Roles']).includes(name),
        )
        .flatMap(
          (r) => (r.Properties['PolicyDocument'] as { Statement: PolicyStatementJson[] }).Statement,
        );
      expect(statements, name).toEqual([
        expect.objectContaining({
          Action: 'dsql:DbConnect',
          Resource: { 'Fn::GetAtt': [clusterId, 'ResourceArn'] },
        }),
      ]);
    }
  });

  it('H-05b: DataStack no longer exports the cluster ARN, and no stack imports it', () => {
    const outputs = Object.values(
      (template('DataStack') as { Outputs: Record<string, { Export?: { Name: string } }> }).Outputs,
    );
    expect(outputs.map((o) => o.Export?.Name ?? '')).not.toContainEqual(
      expect.stringMatching(/ClusterResourceArn/),
    );
    for (const stack of assembly.stacks.filter((s) => s.stackName !== `DataStack-${stage}`)) {
      expect(JSON.stringify(stack.template)).not.toMatch(/ClusterResourceArn/);
    }
  });

  it('H-05: the deploy role may connect as the app role too (the conformance run tests it)', () => {
    const deploy = grants(template('DataStack')).filter((g) =>
      JSON.stringify(g.roles).includes('withinmeans-github-deploy'),
    );
    expect(deploy.flatMap((g) => g.actions)).toEqual(
      expect.arrayContaining(['dsql:DbConnectAdmin', 'dsql:DbConnect']),
    );
  });
});
