# 0006. dev and prod in one account; GitHub Actions with OIDC

- **Status:** Accepted
- **Date:** 2026-11-19

## Context

Free Tier benefits don't apply to accounts inside AWS Organizations. The GitHub repo was made public (ADR 0017), so branch protection is available on GitHub Free.

## Decision

Two stages, `dev` and `prod`, in one AWS account. GitHub Actions authenticates with OIDC (no stored keys); the deploy roles trust only `main` and `v*` tags, never pull requests (since H-06, one role per stage: dev from `main`, prod from `v*` tags). Branch protection blocks direct pushes and unready merges; merging to `main` deploys dev; a `v*` tag deploys prod.

## Consequences

The deliberate tag push is the prod approval. Branch protection guards `main`. (Revised Nov 19, 2026 when the repo went public.) Revised Dec 10, 2026 (H-06): one deploy role per stage. The dev role trusts only `main`, the prod role only `v*` tags, and only the prod role reaches the prod database and backups.
