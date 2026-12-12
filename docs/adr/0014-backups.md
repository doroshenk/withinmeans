# 0014. Daily AWS Backup plus nightly JSON export

- **Status:** Accepted
- **Date:** 2026-11-19

## Context

The spec requires daily backups and a JSON export.

## Decision

AWS Backup takes daily DSQL recovery points (14 days) plus one before every prod migration. A nightly Lambda writes each household's JSON export to a private, versioned S3 bucket (90 days). A restore drill is done once and written up.

## Consequences

A few cents a month. Every new table must be in the export (test-enforced).

## Update (2026-12-11): retention, second region and vault lock (H-13)

The Dec 9, 2026 security review asked whether 14 days in one same-region vault with no lock is enough. The owner decided to keep it as it is:

- **Retention: 14 days, daily, both stages.** No monthly or longer-kept recovery points. Prod also gets an on-demand recovery point before every migration, and the nightly JSON export keeps 90 days of versions in S3, so older history is already there in a second form.
- **No copy to a second region.** The organization's service control policy denies most regions other than us-east-2 (ADR 0001), so a copy would first need that policy opened in the management account. Accepted risk: a region-wide loss of us-east-2 takes the backups and the exports with it.
- **No vault lock.** Accepted risk: anything in this account with broad enough IAM permissions could delete recovery points before their 14 days are up: the admin login, or the shared CDK bootstrap roles that CloudFormation deploys through (see `docs/runbooks/deploy.md`). The app's own roles and the GitHub deploy roles' policies have no permission to delete recovery points. A vault lock in governance mode would close the second case and could be undone; compliance mode would close both but is permanent.

`packages/infra/src/data-stack.test.ts` pins all three (H-13 tests), so changing any of them is a deliberate change that updates this ADR.

**Monthly cost:** effectively nothing. On 2026-12-12 the two vaults held about 24 MB in all (dev 14.5 MB in 14 recovery points, prod 9.2 MB in 24). Even counting every recovery point as a full copy at $0.10 per GB-month (the storage rate the Aurora DSQL pricing page shows for its own backups; the AWS Backup page's DSQL rate table did not render), that is under one cent a month. A longer retention or a second region would have cost about as little: the decision was about risk and simplicity, not cost. The bill's AWS Backup line (Billing → Bills) is the real figure.

**Found in the drill:** prod's on-demand recovery points (taken before each migration by `scripts/backup-now.sh`) have no lifecycle, so they are kept until deleted by hand; on 2026-12-12 prod held 10 of them. And the stack's backup role could not restore until H-13 gave it the AWS-managed restore policy. See `docs/runbooks/restore.md`.
