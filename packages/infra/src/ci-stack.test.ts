import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { CiStack } from './ci-stack.js';

const ACCOUNT = '111111111111'; // fake account for tests
const REGION = 'us-east-2';
const REPO = 'doroshenk/withinmeans';
// GitHub's immutable subject (the repo has use_immutable_subject on): owner and repo IDs, fake here.
const SUBJECT = 'repo:doroshenk@111/withinmeans@222';
const GITHUB = 'token.actions.githubusercontent.com';

function synth(): Template {
  const app = new App();
  const stack = new CiStack(app, 'CiStack', {
    githubSubjectPrefix: SUBJECT,
    env: { account: ACCOUNT, region: REGION },
  });
  return Template.fromStack(stack);
}

interface RoleProps {
  RoleName?: string;
  AssumeRolePolicyDocument: PolicyDoc;
  MaxSessionDuration?: number;
}

/** The role with this name, and its logical ID (policies point at it with `Ref`). */
function roleNamed(template: Template, name: string): { id: string; props: RoleProps } {
  const matches = Object.entries(template.findResources('AWS::IAM::Role')).filter(
    ([, r]) => (r as { Properties: RoleProps }).Properties.RoleName === name,
  );
  expect(matches, `exactly one role named ${name}`).toHaveLength(1);
  const [id, resource] = matches[0] as [string, { Properties: RoleProps }];
  return { id, props: resource.Properties };
}

/** The statements of every policy attached to the role with this name. */
function policyStatements(template: Template, name: string): Statement[] {
  const { id } = roleNamed(template, name);
  return (
    Object.values(template.findResources('AWS::IAM::Policy')) as {
      Properties: { PolicyDocument: PolicyDoc; Roles: unknown[] };
    }[]
  )
    .filter((p) => p.Properties.Roles.some((r) => (r as { Ref?: string }).Ref === id))
    .flatMap((p) => p.Properties.PolicyDocument.Statement);
}

const subOf = (template: Template, name: string): string[] => {
  const cond = (roleNamed(template, name).props.AssumeRolePolicyDocument.Statement[0] as Statement)
    .Condition;
  return [cond?.StringLike?.[`${GITHUB}:sub`] ?? []].flat().sort();
};

const LEGACY = 'withinmeans-github-deploy';
const DEV = 'withinmeans-github-deploy-dev';
const PROD = 'withinmeans-github-deploy-prod';

interface Statement {
  Effect: string;
  Action: string | string[];
  Resource?: unknown;
  Principal?: { Federated?: unknown };
  Condition?: Record<string, Record<string, string | string[]>>;
}
interface PolicyDoc {
  Statement: Statement[];
}

describe('P0-05: CiStack GitHub OIDC provider', () => {
  it('P0-05: creates exactly one GitHub OIDC provider for sts.amazonaws.com', () => {
    const template = synth();
    template.resourceCountIs('AWS::IAM::OIDCProvider', 1);
    template.hasResourceProperties('AWS::IAM::OIDCProvider', {
      Url: `https://${GITHUB}`,
      ClientIdList: ['sts.amazonaws.com'],
    });
  });

  it('H-06: holds the dev and prod deploy roles, and the old shared one until H-06b removes it', () => {
    const names = Object.values(synth().findResources('AWS::IAM::Role'))
      .map((r) => (r as { Properties: RoleProps }).Properties.RoleName)
      .sort();
    expect(names).toEqual([LEGACY, DEV, PROD]);
  });

  it('H-06: each role has its own one policy, and there are no others', () => {
    synth().resourceCountIs('AWS::IAM::Policy', 3);
  });

  it('P0-05: no policy or trust condition uses a bare wildcard', () => {
    const json = JSON.stringify(synth().toJSON());
    expect(json).not.toMatch(/"Resource":"\*"/);
    expect(json).not.toMatch(/"Action":"\*"/);
    expect(json).not.toMatch(/:sub":"(repo:)?\*/);
    expect(json).not.toMatch(/:sub":\[[^\]]*"(repo:)?\*"/);
  });
});

describe.each([LEGACY, DEV, PROD])('P0-05: GitHub deploy role %s', (name) => {
  it('P0-05: the role trusts only the GitHub OIDC provider via AssumeRoleWithWebIdentity', () => {
    const { Statement } = roleNamed(synth(), name).props.AssumeRolePolicyDocument;
    expect(Statement).toHaveLength(1);
    const [stmt] = Statement as [Statement];
    expect(stmt.Effect).toBe('Allow');
    expect(stmt.Action).toBe('sts:AssumeRoleWithWebIdentity');
    expect(JSON.stringify(stmt.Principal)).toMatch(/Federated/);
    expect(JSON.stringify(stmt.Principal)).not.toContain('"AWS"');
    expect(JSON.stringify(stmt.Principal)).not.toContain('"Service"');
    expect(JSON.stringify(stmt.Principal?.Federated)).toContain('GithubOidcProvider');
    expect(stmt.Condition?.StringEquals).toMatchObject({ [`${GITHUB}:aud`]: 'sts.amazonaws.com' });
  });

  it('P0-05: sub is never a pull request, and uses the immutable owner/repo IDs', () => {
    const template = synth();
    const cond = (
      roleNamed(template, name).props.AssumeRolePolicyDocument.Statement[0] as Statement
    ).Condition;
    // Must be StringLike: in StringEquals the `*` in `v*` would be a literal character.
    expect(cond?.StringEquals?.[`${GITHUB}:sub`]).toBeUndefined();
    expect(JSON.stringify(cond)).not.toContain('pull_request');
    const sub = subOf(template, name);
    expect(sub.length).toBeGreaterThan(0);
    for (const value of sub) {
      expect(value).toMatch(/^repo:[^/@]+@\d+\/[^/@]+@\d+:ref:refs\//);
      expect(value).not.toContain(`repo:${REPO}:`);
    }
  });

  it('P0-05: the role can assume only the CDK bootstrap roles', () => {
    const statements = policyStatements(synth(), name);
    expect(statements).toHaveLength(1);
    const [stmt] = statements as [Statement];
    expect(stmt.Effect).toBe('Allow');
    expect(stmt.Action).toBe('sts:AssumeRole');
    const prefix = `arn:aws:iam::${ACCOUNT}:role/cdk-hnb659fds`;
    const resources = [stmt.Resource].flat().map(String).sort();
    expect(resources).toEqual(
      ['deploy', 'file-publishing', 'image-publishing', 'lookup'].map(
        (r) => `${prefix}-${r}-role-${ACCOUNT}-${REGION}`,
      ),
    );
  });

  it('P0-05: session duration is one hour', () => {
    expect(roleNamed(synth(), name).props.MaxSessionDuration).toBe(3600);
  });
});

describe('H-06: one deploy role per stage', () => {
  it('H-06: the dev role trusts only runs from main', () => {
    expect(subOf(synth(), DEV)).toEqual([`${SUBJECT}:ref:refs/heads/main`]);
  });

  it('H-06: the prod role trusts only runs from v* tags', () => {
    expect(subOf(synth(), PROD)).toEqual([`${SUBJECT}:ref:refs/tags/v*`]);
  });

  it('P0-05: the old shared role still trusts main and v* tags until H-06b removes it', () => {
    expect(subOf(synth(), LEGACY)).toEqual([
      `${SUBJECT}:ref:refs/heads/main`,
      `${SUBJECT}:ref:refs/tags/v*`,
    ]);
  });

  it('H-06: exports each role ARN as a stack output (the repository variables hold them)', () => {
    const template = synth();
    template.hasOutput('DeployRoleArn', { Value: Match.anyValue() });
    template.hasOutput('DevDeployRoleArn', {
      Value: { 'Fn::GetAtt': [roleNamed(template, DEV).id, 'Arn'] },
    });
    template.hasOutput('ProdDeployRoleArn', {
      Value: { 'Fn::GetAtt': [roleNamed(template, PROD).id, 'Arn'] },
    });
  });
});
