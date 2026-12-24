import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { DataStack, type Stage } from './data-stack.js';

/** A made-up deploy role name: DataStack only refers to the role, by name. */
const DEPLOY_ROLE = 'test-deploy-role';

function synth(stage: Stage, connectRoleName?: string): Template {
  const stack = new DataStack(new App(), `DataStack-${stage}`, {
    stage,
    ...(connectRoleName === undefined ? {} : { connectRoleName }),
    env: { account: '111111111111', region: 'us-east-2' },
  });
  return Template.fromStack(stack);
}

/** Policies on the deploy role, which is named, not a role this stack makes. */
function deployRolePolicies(template: Template): { Properties: { PolicyName: unknown } }[] {
  return (
    Object.values(template.findResources('AWS::IAM::Policy')) as {
      Properties: { PolicyName: unknown; Roles: unknown[] };
    }[]
  ).filter((p) => p.Properties.Roles.includes(DEPLOY_ROLE));
}

describe('P0-07: DataStack', () => {
  it.each(['dev', 'prod'] as const)('P0-07: %s has exactly one single-Region DSQL cluster', (s) => {
    const template = synth(s);
    template.resourceCountIs('AWS::DSQL::Cluster', 1);
    const [cluster] = Object.values(template.findResources('AWS::DSQL::Cluster'));
    expect(cluster?.Properties).not.toHaveProperty('MultiRegionProperties');
  });

  it('P0-07: prod has deletion protection on', () => {
    synth('prod').hasResourceProperties('AWS::DSQL::Cluster', { DeletionProtectionEnabled: true });
  });

  it('P0-07: dev has deletion protection off so it can be torn down', () => {
    synth('dev').hasResourceProperties('AWS::DSQL::Cluster', { DeletionProtectionEnabled: false });
  });

  it('P0-07: prod cluster is retained if the stack is deleted', () => {
    synth('prod').hasResource('AWS::DSQL::Cluster', {
      DeletionPolicy: 'Retain',
      UpdateReplacePolicy: 'Retain',
    });
  });

  it('P0-07: tags the cluster with its stage', () => {
    synth('dev').hasResourceProperties('AWS::DSQL::Cluster', {
      Tags: Match.arrayWith([{ Key: 'Stage', Value: 'dev' }]),
    });
  });

  it('P0-07: outputs the cluster endpoint for the migration runner', () => {
    const outputs = synth('dev').toJSON().Outputs as Record<string, unknown>;
    expect(Object.keys(outputs)).toContain('ClusterEndpoint');
  });

  it('P0-07: connectRoleName grants dsql:DbConnectAdmin on this cluster only', () => {
    const template = synth('dev', DEPLOY_ROLE);
    template.hasResourceProperties('AWS::IAM::Policy', {
      Roles: [DEPLOY_ROLE],
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 'dsql:DbConnectAdmin',
            Effect: 'Allow',
            Resource: Match.objectLike({ 'Fn::GetAtt': [Match.anyValue(), 'ResourceArn'] }),
          }),
        ]),
      },
    });
  });

  it('P0-07: connectRoleName can also read this stack outputs, and nothing wider', () => {
    const template = synth('dev', DEPLOY_ROLE);
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 'cloudformation:DescribeStacks',
            Effect: 'Allow',
            Resource: { Ref: 'AWS::StackId' },
          }),
        ]),
      },
    });
  });

  it('P0-13: dev and prod attach differently named policies (H-06: each on its own deploy role)', () => {
    const policyName = (stage: Stage): unknown => {
      const policies = deployRolePolicies(synth(stage, DEPLOY_ROLE));
      expect(policies).toHaveLength(1);
      return policies[0]?.Properties.PolicyName;
    };
    expect(policyName('dev')).toBe('withinmeans-data-connect-dev');
    expect(policyName('prod')).toBe('withinmeans-data-connect-prod');
  });

  it('P0-13: connectRoleName can run the on-demand backup: start it on this cluster, watch it, pass only the backup role', () => {
    const template = synth('prod', DEPLOY_ROLE);
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 'backup:StartBackupJob',
            Effect: 'Allow',
            Resource: Match.anyValue(),
          }),
          Match.objectLike({
            Action: 'backup:DescribeBackupJob',
            Effect: 'Allow',
            Resource: '*',
          }),
          Match.objectLike({
            Action: 'iam:PassRole',
            Effect: 'Allow',
            Resource: { 'Fn::GetAtt': [Match.stringLikeRegexp('BackupRole'), 'Arn'] },
            Condition: { StringEquals: { 'iam:PassedToService': 'backup.amazonaws.com' } },
          }),
        ]),
      },
    });
  });

  it('P0-07: without connectRoleName no policy goes on the deploy role', () => {
    // (H-05: the function roles' own policies are counted separately.)
    expect(deployRolePolicies(synth('prod'))).toEqual([]);
  });

  describe('P0-12: backups', () => {
    it.each(['dev', 'prod'] as const)(
      'P0-12: %s has one vault, one plan and one selection',
      (s) => {
        const template = synth(s);
        template.resourceCountIs('AWS::Backup::BackupVault', 1);
        template.resourceCountIs('AWS::Backup::BackupPlan', 1);
        template.resourceCountIs('AWS::Backup::BackupSelection', 1);
      },
    );

    it('P0-12: the plan has a daily rule that keeps recovery points 14 days', () => {
      synth('dev').hasResourceProperties('AWS::Backup::BackupPlan', {
        BackupPlan: {
          BackupPlanRule: [
            Match.objectLike({
              ScheduleExpression: 'cron(0 5 * * ? *)',
              Lifecycle: { DeleteAfterDays: 14 },
              TargetBackupVault: {
                'Fn::GetAtt': [Match.stringLikeRegexp('^Vault'), 'BackupVaultName'],
              },
            }),
          ],
        },
      });
    });

    it('P0-12: the selection is this stage cluster by ARN, with no wildcard', () => {
      synth('dev').hasResourceProperties('AWS::Backup::BackupSelection', {
        BackupSelection: Match.objectLike({
          Resources: [Match.objectLike({ 'Fn::GetAtt': [Match.anyValue(), 'ResourceArn'] })],
        }),
      });
    });

    it('P0-12: the backup role is assumed by AWS Backup and uses the managed backup policy', () => {
      const template = synth('dev');
      template.hasResourceProperties('AWS::IAM::Role', {
        AssumeRolePolicyDocument: {
          Statement: [Match.objectLike({ Principal: { Service: 'backup.amazonaws.com' } })],
        },
        ManagedPolicyArns: Match.arrayWith([
          Match.objectLike({
            'Fn::Join': Match.arrayWith([
              Match.arrayWith([Match.stringLikeRegexp('AWSBackupServiceRolePolicyForBackup$')]),
            ]),
          }),
        ]),
      });
    });

    // H-13: the restore drill found the stack's role could not restore (no dsql:StartRestoreJob),
    // so the runbook's "restore with BackupRoleArn" failed. The managed restore policy fixes it.
    it.each(['dev', 'prod'] as const)(
      'H-13: %s backup role can also restore, with the managed restore policy',
      (s) => {
        synth(s).hasResourceProperties('AWS::IAM::Role', {
          AssumeRolePolicyDocument: {
            Statement: [Match.objectLike({ Principal: { Service: 'backup.amazonaws.com' } })],
          },
          ManagedPolicyArns: Match.arrayWith([
            Match.objectLike({
              'Fn::Join': Match.arrayWith([
                Match.arrayWith([Match.stringLikeRegexp('AWSBackupServiceRolePolicyForRestores$')]),
              ]),
            }),
          ]),
        });
      },
    );

    it('P0-12: outputs what the on-demand backup script needs', () => {
      const outputs = synth('dev').toJSON().Outputs as Record<string, unknown>;
      expect(Object.keys(outputs)).toEqual(
        expect.arrayContaining(['BackupVaultName', 'ClusterArn', 'BackupRoleArn']),
      );
    });

    // H-13 (ADR 0014, Dec 2026): the owner chose to keep 14 days, one region and no vault lock.
    // These pin that decision so a change to any of them is deliberate and updates the ADR.
    it.each(['dev', 'prod'] as const)(
      'H-13: %s keeps one daily rule of 14 days, with no cold storage and no copy to another vault or region',
      (s) => {
        const plans = synth(s).findResources('AWS::Backup::BackupPlan');
        const rules = Object.values(plans).flatMap(
          (p) =>
            (p as { Properties: { BackupPlan: { BackupPlanRule: Record<string, unknown>[] } } })
              .Properties.BackupPlan.BackupPlanRule,
        );
        expect(rules).toHaveLength(1);
        expect(rules[0]).toMatchObject({ Lifecycle: { DeleteAfterDays: 14 } });
        expect(rules[0]?.Lifecycle).not.toHaveProperty('MoveToColdStorageAfterDays');
        expect(rules[0]).not.toHaveProperty('CopyActions');
      },
    );

    it.each(['dev', 'prod'] as const)('H-13: %s vault has no vault lock', (s) => {
      const vaults = synth(s).findResources('AWS::Backup::BackupVault');
      for (const vault of Object.values(vaults)) {
        expect((vault as { Properties: object }).Properties).not.toHaveProperty(
          'LockConfiguration',
        );
      }
    });

    it('P0-12: prod vault is retained, dev vault is destroyed with the stack', () => {
      synth('prod').hasResource('AWS::Backup::BackupVault', { DeletionPolicy: 'Retain' });
      synth('dev').hasResource('AWS::Backup::BackupVault', { DeletionPolicy: 'Delete' });
    });
  });
});
