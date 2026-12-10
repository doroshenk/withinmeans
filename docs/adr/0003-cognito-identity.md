# 0003. Amazon Cognito for identity; households in our database

- **Status:** Accepted
- **Date:** 2026-11-19

## Context

The spec needs email/password, reset, "keep me signed in", invites and later passkeys.

## Decision

Cognito user pool (Essentials tier, Always Free to 10,000 monthly users) handles credentials, reset and tokens. Household, Membership, Invite and roles stay in our database. We build our own sign-in screens. `User.cognito_sub` replaces `password_hash`.

## Consequences

No password handling in our code. The API verifies tokens with `aws-jwt-verify` in the Lambda (no paid authorizer).

## Update: verified emails (H-01, Dec 9, 2026)

The owner decided that sign-up stays open to anyone but every new login must verify its email. Our API still creates the login (so its answer never reveals whether an email exists), now without marking the email verified. After signing in, the browser asks Cognito to email a code (`GetUserAttributeVerificationCode`) and confirms it (`VerifyUserAttribute`). Cognito's own sender sends it, because SES is still in its sandbox; that allows about 50 such emails a day. The API refuses household data until `AdminGetUser` (by the token's `sub`) shows `email_verified`, and remembers confirmed logins for the life of a Lambda instance. No database change was needed. Logins created before this were already marked verified.

An unconfirmed login can't reset its password (Cognito sends reset codes only to verified emails), so an address someone signed up with and never confirmed could stay taken. The owner chose: a sign-up or invite acceptance with that email replaces a login unconfirmed for more than 24 hours, with its user and any household it was alone in.

