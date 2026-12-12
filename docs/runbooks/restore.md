# Restore runbook (Aurora DSQL)

Last drill: 2026-12-12 (H-13), on dev, from the CLI: restored the **oldest** kept recovery point (the 2026-11-29 daily one, 13 days old and due to expire the next day) into a new cluster. The restore job took about 2 minutes. Row check: the restored cluster had 17 tables, 1 household and its last migration was `0009_card_statement_due_date.sql` (applied 2026-11-27), against 24 tables, 2 households and `0021` on the live cluster that day, which is what a Nov 29 copy should show. The restore first **failed** with the stack's backup role (`not authorized to perform: dsql:StartRestoreJob`): it only had the backup policy. It succeeded with the console's `service-role/AWSBackupDefaultServiceRole`, which is also what the 2026-11-22 drill had used. H-13 adds the AWS-managed restore policy to the stack's role; that it then restores with `BackupRoleArn` is still to be confirmed with a restore on dev after the deploy (update this line when done).

Earlier drill: 2026-11-22, on dev, from the console, with `AWSBackupDefaultServiceRole` (job Completed); no row check.

## What is backed up

- AWS Backup takes a recovery point of each stage's DSQL cluster **daily at 05:00 UTC** and keeps it
  **14 days**. Prod also gets an on-demand recovery point before every migration
  (`scripts/backup-now.sh prod`), which has **no** lifecycle: those are kept until deleted by hand
  (H-13). ADR 0014.
- Recovery points live in the stage's **backup vault**. The names are the `BackupVaultName` output
  of `DataStack-<stage>`.
- A backup is never restored over the live cluster. You restore into a **new** cluster, check it,
  then point the app at it or copy rows back (see "After the restore").

## Find things in the console (region us-east-2)

- **AWS Backup → Backup plans**: the plan and its daily rule.
- **AWS Backup → Vaults**: the vault and its recovery points (resource type: Aurora DSQL).
- **AWS Backup → Jobs**: backup jobs (each run) and restore jobs.
- **Aurora DSQL → Clusters**: the live cluster and any restored one.

## Take a backup now (optional)

```bash
scripts/backup-now.sh dev   # waits until the job is COMPLETED
```

## Restore into a new cluster

1. AWS Backup → Vaults → the stage's vault → pick a recovery point → **Restore**.
2. Choose a restore into a new cluster. Choose the backup role from the `BackupRoleArn` output when it asks
   for a role (it has the AWS-managed restore policy since H-13; before that deploy, pick
   `AWSBackupDefaultServiceRole` instead).

   From the CLI instead (what the 2026-12-12 drill did):

   ```bash
   aws backup start-restore-job --region us-east-2 --resource-type DSQL --metadata '{}' \
     --recovery-point-arn <recovery point ARN> --iam-role-arn <BackupRoleArn output>
   aws backup describe-restore-job --region us-east-2 --restore-job-id <id>   # until COMPLETED
   ```

   `CreatedResourceArn` in the job is the new cluster; its endpoint is `<cluster id>.dsql.us-east-2.on.aws`.
3. Wait until the restore job (AWS Backup → Jobs → Restore jobs) shows **Completed**.
4. Aurora DSQL → Clusters: the new cluster appears. Note its endpoint.

## Check it

Connect to the restored cluster's endpoint (the same way `pnpm migrate` does, with an IAM token
for that endpoint) and run `select count(*) from households;`. The count should match the live
cluster at the time of the recovery point. Never paste real data into issues or PRs.

## Clean up the drill

Delete the restored cluster (Aurora DSQL → Clusters → select → Delete). It was created outside
CloudFormation, so the stack knows nothing about it. A restored cluster comes back with deletion
protection **on** (the 2026-12-12 one did), as do production clusters: switch it off first
(Aurora DSQL → Clusters → the cluster → Modify).

## After a real restore

Decide with the owner: point the stage's configuration at the restored endpoint, or copy rows
back. Do not delete the original cluster until the restored one has been checked.

## Tearing down dev

The dev backup vault is deleted with its stack, but AWS refuses to delete a vault that still holds
recovery points. Delete the recovery points first (AWS Backup → Vaults → select → Delete), or wait
for the 14 days to pass.
