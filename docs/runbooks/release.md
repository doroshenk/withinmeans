# Release runbook

How a version reaches prod. Prod holds real data from `v0.2.0` (ADR 0016), so every release from
here on follows this page. Pushing a `v*` tag is the approval to deploy (ADR 0006). Nobody runs
`cdk deploy` or `pnpm migrate` against prod from a laptop.

## What the pipeline does

Pushing the tag runs **Deploy prod** (`.github/workflows/deploy-prod.yml`), which refuses a tag
that is not on `main` and then runs these steps in order:

1. Deploys the email, sign-in, database, API and scheduled-job stacks.
2. Builds the web app and deploys the website.
3. Wakes the prod database (`pnpm wake --stage prod`): one connection and one query that
   reads nothing and changes nothing. See "An idle database" below.
4. Takes an on-demand AWS Backup of the prod database (`scripts/backup-now.sh prod`) and waits
   for it to complete.
5. Runs the database migrations.
6. Checks that the site loads and shows the sign-in form.

A step that fails stops the ones after it, so **no migration runs without a completed backup**.

### An idle database

Aurora DSQL goes **Idle**, then **Inactive**, when nothing has connected to it for a while, and
AWS Backup refuses to back up a cluster in either state. Prod can go days without a connection, and
the migrations, which connect, come after the backup. So the pipeline connects first:

- The wake-up step fails the run if the cluster can't be reached, so nothing after it runs.
- If a backup job still fails because the cluster is not active yet (the message says it is in
  the "Idle" or "Inactive" state), the script tries again after 60 seconds, up to 5 attempts in
  all. The log says why it is waiting. After the fifth the step fails and says so.
- Any other backup failure stops at once, as below.
- Dev is not woken: it is used daily and takes no backup.

A tag's run uses the workflow file as it was at the tag, so a change to these steps reaches prod
with the first release tagged after it merges.

## Before tagging

- [ ] Every ticket of the phase is merged, and its acceptance tests pass.
- [ ] On the commit you will tag, **CI**, **Deploy dev** and **DSQL conformance** are green
      (`gh run list --branch main`). A cancelled run is not green.
- [ ] The change has been tried on `dev.within.doroshenk.com`, signed in, at desktop and phone
      width.
- [ ] Migrations since the last release are listed
      (`git diff --name-only <last tag> origin/main -- packages/db/migrations`) and follow the
      rules below.
- [ ] You have read the prod diff (sign in with the `withinmeans` profile first):
      `AWS_PROFILE=withinmeans pnpm --filter @withinmeans/infra exec cdk diff --context stage=prod --context certificateArn=<prod cert ARN>`.
      Stop on `[-]` or "replace" for the database cluster, the user pool, a bucket or the
      distribution (see [deploy.md](deploy.md)).
- [ ] The newest daily recovery point in the prod backup vault is less than a day old.
- [ ] The GitHub tag ruleset `Release tags` is **Active** (Settings → Rules → Rulesets). It lets only the
      repository admin role, which is you, create, move or delete `v*` tags. If it is missing or
      changed, run `bash scripts/protect-tags.sh` (see [deploy.md](deploy.md)).

## Release

```bash
git switch main
git pull --ff-only
git log -1 --oneline            # the commit you checked above
git tag v0.2.0                  # the next version
git push origin v0.2.0          # push this one tag; it starts "Deploy prod"
gh run list --workflow "Deploy prod" --limit 1
gh run watch <run id>
```

## After the release

- [ ] **Deploy prod** is green, including the backup and the smoke test.
- [ ] The migration step's log lists the migrations you expected.
- [ ] Sign in on `within.doroshenk.com` and open each screen.
- [ ] **Download my data** on the Dashboard screen produces a file. Keep it somewhere private.

## If the backup fails

The run stops before the migrations, so the database is unchanged. The new API and website are
**already live** on the old database, and screens that need a new table will fail until the
migrations run.

1. Read the step's log for the job ID, then AWS Backup → Jobs → Backup jobs for the reason. If
   the log says the cluster was still not active after 5 attempts, check the cluster's status
   (Aurora DSQL → Clusters) and re-run once it shows Active.
2. Fix the cause, then re-run the failed job (`gh run rerun <run id> --failed`). It deploys the
   same tag again and takes a new backup.
3. Never skip the backup step, edit the script to ignore the state, or migrate by hand.

## If a migration fails

Each schema change runs on its own, so the ones before the failure stay applied. A re-run skips
the migrations recorded as finished and runs the failed file again from its first statement.

1. Read the step's log. Do not edit a merged migration, and do not change the database by hand.
2. A passing problem (a timeout, a concurrency conflict): re-run the failed job.
3. A real bug: fix it on `main` through a pull request and release the next patch version
   (`v0.2.1`). A migration that already ran in prod is corrected by a **new** migration. If the
   broken one can never succeed, so that it blocks every later one, stop and decide how to fix
   it before changing any file.
4. Data damaged: restore into a new cluster, following [restore.md](restore.md). Use the
   recovery point taken by the **first run of the release** (its job ID is in that attempt's backup
   log): a re-run takes another backup, of the database as the failure left it. That recovery point
   is kept **14 days** (ADR 0014); after that, use a daily one. Never restore over the live cluster.

## Migration rules from v0.2.0

- Migrations are **forward-only**. A merged migration is never edited, renamed or removed.
- Each migration is DDL only or DML only, and passes the DSQL migration linter.
- Write schema changes so that they can run again (`IF NOT EXISTS`).
- A breaking change takes two releases: **add → backfill → switch → drop**. The first release
  adds the new shape, fills it and switches the code; a later one drops the old shape.
- Migrations run before the new API and jobs are deployed (H-05), so the old API runs on the new
  schema for a few minutes during every deploy. If the backup or a migration fails, the new API is
  not deployed at all.
- There is no rolling back the database. Rolling back code means releasing a fix.

## First release with real data (v0.2.0)

Prod has had only `v0.0.1`, so this release applies every migration since then.

- [ ] SES: your address and your partner's are verified
      (see [aws-account.md](aws-account.md), Email), or the invite cannot be sent.
- [ ] Before signing up, decide whether you are one or two. A partner can be invited **only during
      sign-up**, and a **Just me** household can never add one.
- [ ] After the release, sign up on `within.doroshenk.com`. If you are two, choose
      **Me and a partner** (the default is **Just me**), create your login, then fill in your
      partner and choose **Send invite & finish** without leaving the page. The invite expires
      in 7 days.
- [ ] Choose **Start setting up**, pick your first month, then work through bank accounts and
      cushion, paychecks, bill categories, recurring bills and credit cards. Investments and income
      splits show "coming soon" until `v0.3.0`.
- [ ] Enter nicknames only: never a card or account number.

## Releasing v0.3.0 (investments and money moves)

This release applies six new migrations, `0010_holdings.sql` to `0015_carry_ins.sql`. Each one
only creates tables or indexes, so nothing you entered since `v0.2.0` changes. Tag it `v0.3.0`
and follow the steps above.

Then, on `within.doroshenk.com`, put your investments in. **Start setting up** on the Dashboard
screen opens the wizard again; choose a step in its list.

- [ ] Step 7, **Investments**: each ticker you own, how it pays, its shares and price. Leave the
      brokerage cash for the last step below. Nicknames and tickers only, never an account number.
- [ ] Step 8, **Where income goes**: pick a preset and choose **Save & continue**; nothing is saved
      until you do. These first splits cover every month you have tracked. Later changes are made on
      **Allocation settings** and apply from this month or next month.
- [ ] On **Bills & cash flow**, choose **Open {month}** for the month if it is not open: money can
      only be moved in a month that has been started.
- [ ] On **Investment income**, log the month's option premiums and dividends so far, then
      check off the moves you have already made.
- [ ] Last, go back to step 7 and enter the brokerage cash as it stands today. A reinvest move
      checked off after the cash was entered is added to it, so entering the cash first would count
      your past moves twice.

Until starting a month lands (`v0.4.0`), nothing is carried from one month into the next: each
month's carry-in is $0 on the site.

## Releasing v0.4.0 (dashboard, accounts and months)

**Open {month}** is gone: from `v0.4.0` use **Start {month}**, offered on the Dashboard and Bills from
the Monday the new month begins. A month opened early with the old button is still wrapped up this
way, and gets its carry-over then. This includes migration `0019`, which only adds a column.

## Releasing F-04 (quarterly dividends)

This release applies migration `0022_quarterly_dividends.sql`. It is DDL only and additive:

- `split_settings` gets a nullable `reinvest_quarterly_pct` column. Every split saved before it reads
  0% for reinvest quarterly, so no month's figures change.
- The checks on holdings' pay frequency, dividend payments' income type, split settings' income type
  and 100% total, and money moves' and carry-ins' bucket are replaced to accept `quarterly` and
  `reinvest_quarterly`. No row is rewritten.
- The old API runs on the new schema for a few minutes during the deploy, and every check still
  accepts what it writes.

Nothing changes on the site until you set a holding to **Quarterly** (Accounts). Its payments are then
logged on Investment income's **Quarterly dividends** tab and go all to **Reinvest · quarterly
payers** until you save another split for quarterly dividends on Allocation settings.

**Rolling back:** redeploying the previous tag is safe only until a quarterly holding, payment, split or
move is saved. After that the old site cannot read those rows: fix forward with a new release instead,
and never edit the database by hand.

## The side-by-side month

Run the site and your Google Sheet together for one full calendar month, starting with the first
month you enter in prod.

1. Import [side-by-side.csv](side-by-side.csv) into a **private** Google Sheet (File → Import),
   one tab per week. This repo is public: never commit a filled-in copy, a screenshot with real
   figures or an export of your data.
2. Once a week, fill in **Site** and **Google Sheet** on the same day, then **Difference**.
3. Explain every difference (ADR 0016). A timing difference or a mistake in the Sheet is fine
   once written down. Anything else is a bug: open an issue that describes it with made-up
   figures.
4. For money moves (from `v0.3.0`), run a full calendar month that starts after the release, or
   the month of the release with all of its income logged. The site's carry-in is $0, so start the
   Sheet's from $0 too, or write the amount you carried in down as the explanation of that
   difference. Compare **Carries into** at the month's end, but expect the next month on the site to
   start from $0.
5. The month passes when its last week has no unexplained difference and no open bug about a
   wrong figure.

## Find it in the console (region us-east-2)

- **CloudFormation → Stacks:** the `-prod` stacks; the Events tab shows what a deploy changed.
- **AWS Backup → Jobs → Backup jobs:** the on-demand job the deploy started, and its state.
- **AWS Backup → Vaults:** the vault named by the `BackupVaultName` output of `DataStack-prod`.
- **Aurora DSQL → Clusters:** the prod database. Deletion protection stays on.
- **CloudWatch → Log groups:** the prod API's logs, if a screen fails after a release.
