# AWS account runbook

The Within Means AWS account: how it was set up, what to check, and the dates to track.
This repo is public. Never write the account ID, email addresses or keys here. Keep the
account ID in your own shell as `WITHINMEANS_AWS_ACCOUNT_ID`.

## Accounts and billing

Within Means runs in a **member account** of the owner's AWS Organization. The organization's
**management account** pays for everything, and the Free plan credits live there, not in the
member account. The member account's Billing pages are empty or read-only.

## Dates to track

- Free plan credit expiry: 2027-11-12
- Free plan credits: $120
- Read both in the **management account**: Billing and Cost Management → Free Tier.
- **Before that date, switch the management account to the Paid plan** (Billing and Cost
  Management → Account → Account plan). If you don't, the Free plan ends and the account is
  closed (ADR 0001). Set a calendar reminder for 2027-10-29.

## Region

Everything deploys to **us-east-2 (Ohio)**. A service control policy (SCP) from the owning
organization denies other regions, for example CloudFormation in us-east-1.

- The SCP can't be changed from this account. The owner can edit it in the management account
  (Organizations → Policies → Service control policies).
- CloudFront needs its ACM certificate in us-east-1. The SCP's `UsEast1Partitional` statement
  already allows `acm:*` and `cloudfront:*` there, but not CloudFormation, S3, SSM or ECR, so
  CDK can't deploy to us-east-1. The certificates are therefore created by hand in the ACM
  console (see the website section below).
- When you look for a stack in the console, set the region selector to us-east-2 first.

## Baseline checklist (P0-04)

Only the owner can do the console steps. Order matters.

1. **Root MFA.** Sign in as the root user → account menu → Security credentials →
   Multi-factor authentication → Assign MFA device. Afterwards, never use root for daily work.
2. **Admin user.** This account sits in an AWS Organization owned by someone else, so
   IAM Identity Center can't be enabled. Use an IAM user instead: IAM → Users → Create user
   `withinmeans-admin` with console access → attach `AdministratorAccess` → register MFA.
3. **CLI profile `withinmeans`.** Run `aws login --profile withinmeans --region us-east-2`
   in PowerShell (it needs a real Windows console) and sign in as the IAM user. Sign in
   again the same way when the session expires.
4. **Budget.** Billing and Cost Management → Budgets → Create budget → Cost budget, monthly,
   $1, alert at 100% of actual cost to the owner's email.
5. **Credit expiry.** In the management account, Billing and Cost Management → Free Tier:
   confirm the date above.
6. **CDK bootstrap.** Run `cdk bootstrap aws://<account>/us-east-2` once, using the
   `withinmeans` profile.

## Verify

```bash
export WITHINMEANS_AWS_ACCOUNT_ID=<12-digit account id>
aws sts get-caller-identity --profile withinmeans
pnpm exec vitest run --project tooling tooling/aws
```

The ARN must end in `user/withinmeans-admin`, not `:root`.

## Find it in the console

- **Free Tier:** management account → Billing and Cost Management → Free Tier. Remaining
  credits and the end date.
- **Admin user and MFA:** IAM → Users → `withinmeans-admin` → Security credentials → MFA. Root MFA:
  account menu → Security credentials.
- **Budget:** Billing and Cost Management → Budgets → the $1 budget and its alert.
- **CDKToolkit:** CloudFormation → Stacks (us-east-2) → `CDKToolkit`, created by `cdk bootstrap`. It holds
  the S3 bucket, the ECR repository and the IAM roles that CDK deploys through. Never delete it.

## GitHub deploy roles (P0-05, H-06)

GitHub Actions deploys without stored AWS keys. GitHub gives each run a short-lived signed
token, an **OIDC identity provider** in AWS makes AWS trust it, and an IAM role accepts the token
only from the right place. There is one role per stage (H-06):

| Role | Trusts runs from | Used by | Reaches |
|---|---|---|---|
| `withinmeans-github-deploy-dev` | `main` only | Deploy dev, DSQL conformance, AWS identity check | the dev database and stack outputs |
| `withinmeans-github-deploy-prod` | `v*` tags only | Deploy prod | the prod database, stack outputs and on-demand backups |
| `withinmeans-github-deploy` (old, shared) | `main` and `v*` tags | nothing, once H-06 is merged | no database; removed by H-06b (#210) |

Never pull requests: the repo is public. In CiStack each role can only assume the CDK bootstrap
roles; each stage's `DataStack` grants its own role its database (`dsql:DbConnectAdmin`,
`dsql:DbConnect`), its outputs and its backups. The bootstrap roles are still shared by both
stages, so the dev role could deploy a prod stack through CloudFormation; separate bootstraps
would close that.

- **Subject format:** this repo has `use_immutable_subject` on, so GitHub tokens carry numeric
  IDs: `repo:doroshenk@<owner-id>/withinmeans@<repo-id>:ref:refs/heads/main`. The IDs are public
  (`gh api repos/doroshenk/withinmeans --jq '.owner.id, .id'`). A trust policy written with the
  plain `repo:owner/name` form never matches and fails with "Not authorized to perform
  sts:AssumeRoleWithWebIdentity".
- **Defined in:** `packages/infra/src/ci-stack.ts` (`CiStack`, one per account, not per stage).
- **Deployed by hand** with the admin profile, because the roles can't deploy themselves:
  `AWS_PROFILE=withinmeans pnpm --filter @withinmeans/infra exec cdk deploy CiStack`. Redeploy
  the same way after changing the stack.
- **GitHub repository variables** hold the role ARNs (they contain the account ID, so they live
  in GitHub settings, not in the repo): Settings → Secrets and variables → Actions → Variables.
  - `AWS_DEV_DEPLOY_ROLE_ARN`: the `DevDeployRoleArn` output of CiStack.
  - `AWS_PROD_DEPLOY_ROLE_ARN`: the `ProdDeployRoleArn` output.
  - `AWS_DEPLOY_ROLE_ARN`: the old shared role. Delete it in H-06b (#210).
  
  The deploy stops with "Set the … repository variable" if its stage's variable is missing.
- **Check it:** Actions → "AWS identity check" → Run workflow on `main`. The log shows
  `aws sts get-caller-identity` returning an assumed-role ARN for `withinmeans-github-deploy-dev`.

### Switching to the per-stage roles (H-06, once)

1. **Before merging H-06:** deploy CiStack from the H-06 branch with the admin profile (command
   above). It adds the two roles and keeps the old one, so `main` still deploys.
2. Copy `DevDeployRoleArn` and `ProdDeployRoleArn` from the CiStack outputs
   (CloudFormation → Stacks → `CiStack` → Outputs) into the two repository variables.
3. Merge H-06. Deploy dev and conformance now run as the dev role. `DataStack-dev` moves the dev
   database grant from the old role to the dev role.
   - **Conformance on the merge commit fails once, as expected:** it starts at the same time as
     Deploy dev, before the dev role has its grant. After Deploy dev is green, re-run it (Actions →
     DSQL conformance → Run workflow on `main`) and wait for green before tagging.
   - If Deploy dev fails with AccessDenied on `pnpm migrate` right after the `DataStack-dev` step,
     IAM had not caught up yet: re-run the failed job.
4. Release the next version. Deploy prod runs as the prod role, and `DataStack-prod` moves its
   grants to it. The same IAM delay can hit `pnpm wake` or the backup once: re-run the failed job
   (the earlier stacks are already deployed, so it starts again from the database steps).
5. **H-06b (#210):** remove the old role from CiStack, redeploy CiStack, delete
   `AWS_DEPLOY_ROLE_ARN`, and unmap the old role from the dev database.

### Find it in the console (set the region to us-east-2)

- **IAM → Identity providers:** `token.actions.githubusercontent.com`, the GitHub OIDC provider.
- **IAM → Roles → `withinmeans-github-deploy-dev` / `-prod` → Trust relationships:** the trust
  policy. Read the `sub` condition: `refs/heads/main` for dev, `refs/tags/v*` for prod.
- **IAM → Roles → each role → Permissions:** the CiStack policy, `sts:AssumeRole` on the four
  `cdk-hnb659fds-*` bootstrap roles, plus `withinmeans-data-connect-<stage>` from that stage's
  DataStack (dev role: dev only; prod role: prod only).
- **CloudFormation → Stacks → `CiStack`:** the stack that created the provider and the roles.

## Sign-in: two-step sign-in with an authenticator app (H-09)

Each member can turn on two-step sign-in from the dashboard ("Two-step sign-in"). After that,
signing in asks for a 6-digit code from an authenticator app on their phone, as well as the
password. It is optional per member and never forced on anyone.

- **What it is in AWS:** a setting on the Cognito user pool (`AuthStack-<stage>`): MFA *optional*,
  with *authenticator apps* (TOTP "software tokens") as the only second step. There is no SMS,
  so it costs nothing. The secret lives in Cognito; our database never sees it.
- **Find it in the console:** Cognito → User pools → `AuthStack-<stage>`'s pool → Authentication
  → Sign-in → Multi-factor authentication. To see one member's setting: the pool → Users → the
  user → "MFA setting" / "Configured MFA".
- **Forgot password doesn't skip it:** after a reset, signing in still asks for the code.

### If a member loses their phone (recovery)

Cognito has no backup codes, and there is no self-service way around the code. That is the
point of it. Recovery is done by the owner, who holds the AWS account:

1. **Confirm it really is them,** in person or by a phone call to a number you already know.
   Never act on an email alone: someone who has taken over their email could ask for the same.
2. **Turn two-step sign-in off for that login** (signed in with `aws login --profile withinmeans
   --region us-east-2`). Find the pool ID in the `AuthStack-<stage>` outputs (`UserPoolId`):

   ```bash
   AWS_PROFILE=withinmeans aws cognito-idp admin-set-user-mfa-preference \
     --region us-east-2 \
     --user-pool-id <UserPoolId> \
     --username <their sign-in email> \
     --software-token-mfa-settings Enabled=false,PreferredMfa=false
   ```

   In PowerShell, set `$env:AWS_PROFILE = 'withinmeans'` first and put the command on one line.
   This changes only the second step. Their password, data and household are untouched.
3. **Check it:** Cognito console → the pool → Users → the user: "Configured MFA" is empty (or
   run `aws cognito-idp admin-get-user` with the same pool and username: no `UserMFASettingList`).
4. **They sign in with only their password,** then turn two-step sign-in on again from the
   dashboard with their new phone. Scanning the new QR code replaces the old secret.

If the owner is the one who lost their phone, the steps are the same: their own sign-in to the
AWS account, which is separate from the app's, is the way back in.

## Website: S3, CloudFront and the domain (P0-10)

The web app is a set of files in a **private S3 bucket**. **CloudFront** (a content delivery
network) serves them over HTTPS at `within.doroshenk.com` (prod) and `dev.within.doroshenk.com`
(dev) and forwards `/api/*` to the HTTP API. There is no Route 53: DNS lives at Network Solutions.

- **Defined in:** `packages/infra/src/web-stack.ts` (`WebStack-<stage>`, us-east-2). The certificate is the one thing in us-east-1: switch the console region selector to N. Virginia to see it.
- **The certificate is not in CDK.** CloudFront only accepts a certificate from us-east-1, and the
  SCP blocks CloudFormation there (see Region above). You create it by hand once per stage and
  give `WebStack` its ARN.

### Steps (once per stage; do dev first)

Use the IAM user `withinmeans-admin` in the Within Means account, never root.

1. **Check access:** `aws acm list-certificates --region us-east-1` with the `withinmeans`
   profile returns an empty list (not an access error).
2. **Request the certificate:** console → Certificate Manager → region **US East (N. Virginia)
   us-east-1** → Request → Request a public certificate → domain `dev.within.doroshenk.com`
   (prod: `within.doroshenk.com`) → DNS validation → RSA 2048 → Request.
3. **Validate:** open the certificate; under Domains copy the CNAME name and value into
   Network Solutions (if the form appends `.doroshenk.com`, enter the host without it, e.g.
   `_abc123.dev.within`). The status goes from Pending validation to Issued (minutes).
4. **Copy the certificate ARN** from the certificate's detail page. It contains the account ID:
   keep it in your shell, never in the repo.
5. **Deploy the website:**
   `pnpm --filter @withinmeans/infra exec cdk deploy ApiStack-dev WebStack-dev --context stage=dev --context certificateArn=<arn>`.
   It prints `SiteDomain`, `DistributionDomain` and `BucketName` (also under CloudFormation →
   the stack → Outputs, region us-east-2). CloudFront takes 5 to 15 minutes to create.
6. **Point the name at CloudFront:** at Network Solutions add CNAME `dev.within` →
   `<DistributionDomain>` (prod: `within` → its distribution domain).
7. **Check:** `https://dev.within.doroshenk.com` shows a valid certificate. Until the web app is
   uploaded (a later ticket) the page is an S3 "Access Denied" XML error. Any `/api/...` path
   answers from the API instead.

Without `--context certificateArn`, synth uses a placeholder ARN so CI can check the template;
a real deploy with it fails.

### Gotchas

- **Network Solutions wildcard A record.** The domain came with a wildcard `*` A record
  (168.62.198.235, a parking server). It answered IPv4 lookups for the new names, so browsers
  got `ERR_CONNECTION_RESET` even though the CNAMEs were right. Delete it. Network Solutions
  syncs its nameservers slowly (DNS TTL 3600): check with
  `nslookup -type=A some-random-name.doroshenk.com ns56.worldnic.com` (no answer means gone).
- The GitHub deploy role can assume only the us-east-2 CDK bootstrap roles, which suits
  `WebStack` and `ApiStack`.
- The dev bucket is removed with its stack, but S3 refuses to delete a non-empty bucket: empty it
  first (S3 → the bucket → Empty). The prod bucket is always kept.
- Paths without a file extension load the app through a CloudFront Function on the default
  behavior only, so `/api/*` errors stay JSON.

### Find it in the console

- **Certificate Manager (us-east-1):** the certificate, Pending validation → Issued.
- **CloudFront → Distributions:** the distribution. Origins tab: the bucket (with Origin
  access control) and the API host. Behaviors tab: `/api/*` (caching disabled, all viewer
  headers except Host forwarded, so Authorization reaches the API) and Default (`*`, the bucket).
  Function associations on the default behavior: the SPA rewrite function.
- **S3 → Buckets:** the `WebStack-<stage>` bucket → Permissions: "Block all public access" is
  on, and the bucket policy allows only that distribution.

## Email: SES for partner invites (P1-03)

**SES** (Simple Email Service) sends the partner invite from the `no-reply` address on
`within.doroshenk.com` (ADR 0008). It is the only email we send; password reset is Cognito's own. Nothing receives mail.

- **Defined in:** `packages/infra/src/email-stack.ts` (`EmailStack`, us-east-2). One stack for both
  stages, because the sending identity belongs to the account. The deploy workflow includes it.
- **The API's permission:** the API function's role may call `ses:SendEmail` only on this one
  identity and only from the no-reply address (`ApiStack`).
- **Sandbox:** a new SES account can only send to addresses you have verified. That is fine here:
  there are two people. Ask AWS for production access later only if you need more.

### Steps (once)

1. **Deploy the stack:** `pnpm --filter @withinmeans/infra exec cdk deploy EmailStack`
   (with the `withinmeans` profile). The outputs list `DkimName1..3` and `DkimValue1..3`.
2. **DKIM records:** at Network Solutions add three CNAMEs, host = each `DkimName` (if the form
   appends `.doroshenk.com`, leave that part off, as for the ACM records), value = its `DkimValue`.
3. **DMARC and MAIL FROM records:** add the rest of the records in "DNS records at Network
   Solutions" below.
4. **Verify both people's addresses:** SES console → Configuration → Identities → Create identity
   → Email address, once for yours and once for your partner's. Open each confirmation email and
   click the link.
5. **Check:** the domain identity shows "Verified" and DKIM "Successful" (DNS can take a few hours).
6. **Allow the API to build links:** nothing to do; `APP_URL` is set by `ApiStack` per stage.

### DNS records at Network Solutions (H-08)

Every mail record lives on the `within` subdomain. Do **not** add or change anything on the
root domain `doroshenk.com`: its mail is Gmail, and its MX records belong to Google. Where the form
appends `.doroshenk.com`, enter the host without it.

| Host | Type | Value | Why |
|---|---|---|---|
| each `DkimName1..3` | CNAME | its `DkimValue1..3` (EmailStack outputs) | DKIM: SES signs every message; receivers check the signature here. |
| `mail.within` | MX | priority `10`, server `feedback-smtp.us-east-2.amazonses.com` (output `MailFromMx`) | Custom MAIL FROM: bounces come back to SES through this domain. |
| `mail.within` | TXT | `v=spf1 include:amazonses.com ~all` (output `MailFromSpf`; leave the quotes off if the form adds its own) | SPF: says SES may send for `mail.within.doroshenk.com`. |
| `_dmarc.within` | TXT | see the stages below | DMARC: what receivers do with mail that fails DKIM and SPF, and where they report. |

Until the `mail.within` MX record exists, SES sends with its own `amazonses.com` MAIL FROM, as before
(SES → Identities → within.doroshenk.com → Custom MAIL FROM domain shows "Pending", and "Failed" after
about 72 hours without the record). If it shows "Failed" after the records are in, choose **Edit** on the
Custom MAIL FROM domain and save it unchanged: SES looks for the records again. Mail still passes
DMARC on DKIM alone; the MAIL FROM records add aligned SPF, so DMARC still passes if DKIM breaks.

**DMARC stages.** Change `_dmarc.within` one stage at a time, and move on only if the reports show
nothing but SES passing:

1. **Report:** `v=DMARC1; p=none; rua=mailto:<an address at doroshenk.com>`. The address is on
   `doroshenk.com`, the same organizational domain, so no authorization record is needed. A report
   address on another domain, such as `gmail.com`, only works if that domain publishes one (DMARC,
   RFC 7489 §7.1), and Google won't. It must receive mail through doroshenk.com's Gmail, and it is
   public in DNS, so prefer an alias over your own address. Daily aggregate reports (zipped XML) arrive from each large mail
   provider that saw our mail. Read them for about two weeks: every row should show SES's servers with
   DKIM `pass` (and SPF `pass` once MAIL FROM is set up). Any other sender means something sends as
   `within.doroshenk.com`; find out what before going on.
2. **Quarantine:** `v=DMARC1; p=quarantine; rua=mailto:<an address at doroshenk.com>`. Failing mail goes
   to spam. Send yourself an invite (sign-up with a partner on dev) and check it reaches the
   inbox in Gmail and Outlook. While SES is in the sandbox, verify the Outlook address under
   Identities first, or the send fails for a reason that has nothing to do with DMARC. Wait another two weeks of clean reports.
3. **Reject:** `v=DMARC1; p=reject; rua=mailto:<an address at doroshenk.com>`. Failing mail is refused.
   Check an invite reaches the inbox again.

If an invite stops arriving at any stage, go back one stage and read the latest report. Check a
record from any shell with `nslookup -type=TXT _dmarc.within.doroshenk.com`,
`nslookup -type=MX mail.within.doroshenk.com` and `nslookup -type=TXT mail.within.doroshenk.com`.

### Find it in the console

- **SES → Configuration → Identities → within.doroshenk.com:** Identity status Verified; the
  Authentication tab shows DKIM "Successful" and the three CNAMEs, and the Custom MAIL FROM domain
  `mail.within.doroshenk.com` "Successful" once its two records are in.
- **SES → Configuration → Identities:** your and your partner's email addresses, status Verified.
- **SES → Account dashboard:** "Sandbox" banner and the sending quota.
- **IAM → Roles → the ApiFunction role → Permissions:** the `ses:SendEmail` statement.
