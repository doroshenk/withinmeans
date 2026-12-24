
## Hardening notes

- **Only the owner can create, move or delete `v*` tags** (H-07): the tag ruleset `Release tags` (Settings →
  Rules → Rulesets) blocks everyone else, including apps and workflow tokens. Only the repository
  admin role bypasses it, and the owner is the only admin. Anything given admin access to the repo's
  settings could also change the ruleset itself.
  The "tag is on main" check lives in the tagged commit's own workflow file, so someone who could push a
  tag could tag a branch that removes it; the ruleset closes that. It is defined in
  `scripts/tag-ruleset.json`; edit that and run `bash scripts/protect-tags.sh`, not the settings page.
  It doesn't stop the owner's own mistakes, or anything signed in as the owner.
- **Every action is pinned to a commit SHA** (H-10), with its version in a comment:
  `actions/checkout@<40-character SHA> # v7.0.1`. A tag such as `v7` can be moved to other code by
  whoever controls the action's repo; a SHA can't. The deploy workflows hold AWS credentials, so this
  matters most there. Dependabot (H-03) proposes new SHAs and updates the comment; review those PRs
  like code. A tooling test (`tooling/ci/pinned-actions.test.ts`) fails on any unpinned `uses:`.
- **Dependency advisories** (H-12): CI's `checks` job runs `pnpm audit --prod --audit-level high`
  and fails on a high or critical advisory in anything that ships. Dev tools aren't in that gate:
  Dependabot alerts (H-03) raise those. Clear one by updating the tool, or, if its own version range
  doesn't allow the fix yet, with an override in `pnpm-workspace.yaml` that names the GHSA advisory in
  a comment (a tooling test enforces the comment). Remove an override once the tool's next release
  takes the fixed version (`pnpm why <package>`). At H-12 all of `pnpm audit` was clean. If the audit
  step fails on a PR that didn't touch dependencies, a new advisory was published: fix it on its own
  branch with an update or an override.
- Each stage has its own deploy role (H-06, see `docs/runbooks/aws-account.md`): the dev role is trusted
  only from `main` and reaches only dev's database; the prod role is trusted only from `v*` tags and is the
  only one that reaches prod's database and backups. Both still assume the shared CDK bootstrap roles, so a
  workflow on `main` could deploy a prod stack through CloudFormation; separate bootstraps would close that.
- The deploy migrates before it deploys the API and jobs (H-05), so the old API code briefly runs on
  the new schema; the two-release migration rule (add → backfill → switch → drop) is what makes that
  safe. `pnpm migrate` first creates the `withinmeans_app` database role if it is missing and maps the
  API and export functions' IAM roles (DataStack outputs) to it with `AWS IAM GRANT`.

## Gotchas

- **Recreating a website stack: remove its CNAME first.** CloudFront refuses to create a distribution for
  `dev.within.doroshenk.com` while that name's CNAME points at another (even deleted) distribution
  ("incorrectly configured DNS record that points to another CloudFront distribution"). Delete the CNAME
  at Network Solutions, deploy, then add the CNAME for the new `DistributionDomain`. The site is down in between.
- **Stack outputs are imported across stacks.** `ApiStack` and `JobsStack` import from `DataStack` (the cluster and, since H-05, the roles their functions run as), and
  `WebStack` from `ApiStack`, so a stack can't be deleted (or its exported cluster/API value replaced) while
  another uses it. Delete in the order Web, Api, Jobs, Data. A backup vault must be emptied of recovery
  points before its stack can be deleted, and the export bucket (all versions) before `JobsStack`.
- **AccessDenied right after a `DataStack-<stage>` step that changed a grant:** IAM can take a minute
  to apply it, so `pnpm migrate`, `pnpm wake` or the backup can fail once with AccessDenied. Re-run the
  failed job; the stacks already deployed are not touched again.
- **Deleting the cluster behind a stack leaves the stack unable to update** (CloudFormation reads the
  missing cluster and fails). After a restore drill, delete the *restored* cluster, never the original.
- **Read the prod diff before tagging** (you run it, never deploy from a laptop):
  `pnpm --filter @withinmeans/infra exec cdk diff --context stage=prod --context certificateArn=<prod cert ARN>`.
  A prod stack created before a ticket added resources shows those as `[+]` the first time (for example
  the backup vault, plan and role in `DataStack-prod` after P0-12). That is expected. Stop only for
  `[-]` or "replace" on the cluster, the user pool, the bucket or the distribution. If CDK says it
  "Could not create a change set" it falls back to a template diff, which is less exact about
  replacements; re-run with `-v` to see why. An existing distribution is not replaced, so its
  `DistributionDomain` and your `within` CNAME stay the same.
