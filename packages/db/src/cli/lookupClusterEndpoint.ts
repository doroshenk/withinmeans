import { CloudFormationClient, DescribeStacksCommand } from '@aws-sdk/client-cloudformation';

const cloudFormation = new CloudFormationClient({ region: 'us-east-2' });

/** Reads the ClusterEndpoint output of a CloudFormation stack. */
export async function lookupClusterEndpoint(stack: string): Promise<string> {
  const { Stacks } = await cloudFormation.send(new DescribeStacksCommand({ StackName: stack }));
  const value = Stacks?.[0]?.Outputs?.find((o) => o.OutputKey === 'ClusterEndpoint')?.OutputValue;
  if (value === undefined) throw new Error(`Stack ${stack} has no ClusterEndpoint output`);
  return value;
}

/** H-05: the ARNs of the IAM roles the API and export functions run as (DataStack outputs). */
export async function lookupFunctionRoles(stack: string): Promise<string[]> {
  const { Stacks } = await cloudFormation.send(new DescribeStacksCommand({ StackName: stack }));
  const outputs = Stacks?.[0]?.Outputs ?? [];
  return ['ApiFunctionRoleArn', 'ExportFunctionRoleArn'].map((key) => {
    const value = outputs.find((o) => o.OutputKey === key)?.OutputValue;
    if (value === undefined) throw new Error(`Stack ${stack} has no ${key} output`);
    return value;
  });
}
