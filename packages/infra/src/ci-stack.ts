import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import {
  OidcProviderNative,
  PolicyStatement,
  Role,
  WebIdentityPrincipal,
} from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';

export interface CiStackProps extends StackProps {
  /**
   * GitHub's immutable `sub` prefix, `repo:<owner>@<owner-id>/<repo>@<repo-id>`. This repo has
   * use_immutable_subject on, so tokens carry the numeric IDs instead of the names. The IDs are
   * public, and unlike names they survive renames and can't be claimed by someone else.
   */
  readonly githubSubjectPrefix: string;
}

const GITHUB_ISSUER = 'token.actions.githubusercontent.com';
/** Default CDK bootstrap qualifier; see `cdk bootstrap`. */
const BOOTSTRAP_QUALIFIER = 'hnb659fds';
const BOOTSTRAP_ROLES = ['deploy', 'file-publishing', 'image-publishing', 'lookup'] as const;

/** The deploy role of each stage, named so each DataStack can grant its database to its own. */
export const deployRoleName = (stage: 'dev' | 'prod'): string =>
  `withinmeans-github-deploy-${stage}`;

/**
 * Lets GitHub Actions deploy without stored AWS keys. GitHub hands each workflow run a signed
 * token; the OIDC provider makes AWS trust it. H-06: one role per stage. The dev role accepts only
 * runs from `main`, the prod role only runs from `v*` tags (never pull requests: the repo is
 * public). Each stage's DataStack gives its own role its database and backups. The roles can do
 * one thing here: assume the CDK bootstrap roles, which hold the real deploy permissions.
 */
export class CiStack extends Stack {
  constructor(scope: Construct, id: string, props: CiStackProps) {
    super(scope, id, props);

    const provider = new OidcProviderNative(this, 'GithubOidcProvider', {
      url: `https://${GITHUB_ISSUER}`,
      clientIds: ['sts.amazonaws.com'],
    });

    const deployRole = (logicalId: string, roleName: string, refs: string[]): Role => {
      const role = new Role(this, logicalId, {
        roleName,
        maxSessionDuration: Duration.hours(1),
        assumedBy: new WebIdentityPrincipal(provider.oidcProviderArn, {
          StringEquals: { [`${GITHUB_ISSUER}:aud`]: 'sts.amazonaws.com' },
          StringLike: {
            [`${GITHUB_ISSUER}:sub`]: refs.map((ref) => `${props.githubSubjectPrefix}:ref:${ref}`),
          },
        }),
      });
      role.addToPolicy(
        new PolicyStatement({
          actions: ['sts:AssumeRole'],
          resources: BOOTSTRAP_ROLES.map(
            (name) =>
              `arn:aws:iam::${this.account}:role/cdk-${BOOTSTRAP_QUALIFIER}-${name}-role-${this.account}-${this.region}`,
          ),
        }),
      );
      return role;
    };

    const dev = deployRole('DevDeployRole', deployRoleName('dev'), ['refs/heads/main']);
    const prod = deployRole('ProdDeployRole', deployRoleName('prod'), ['refs/tags/v*']);
    // The old shared role: the workflows on main use it until this PR merges, so it stays until
    // H-06b (#210), after the first release deployed with the prod role. It reaches no database.
    const shared = deployRole('DeployRole', 'withinmeans-github-deploy', [
      'refs/heads/main',
      'refs/tags/v*',
    ]);

    new CfnOutput(this, 'DevDeployRoleArn', { value: dev.roleArn });
    new CfnOutput(this, 'ProdDeployRoleArn', { value: prod.roleArn });
    new CfnOutput(this, 'DeployRoleArn', { value: shared.roleArn });
  }
}
