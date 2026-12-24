#!/usr/bin/env bash
# Takes an on-demand AWS Backup recovery point of one stage's DSQL cluster and waits for it.
# The prod deploy runs this before migrations (ADR 0014). Usage: scripts/backup-now.sh dev|prod
# Needs AWS credentials for the account and these CloudFormation outputs on DataStack-<stage>.
set -euo pipefail
# Started from PowerShell, Git Bash may not have its own tools (sleep) on PATH.
PATH="/usr/bin:$PATH"

stage="${1:?usage: backup-now.sh dev|prod}"
case "$stage" in dev | prod) ;; *) echo "stage must be dev or prod" >&2; exit 2 ;; esac
stack="DataStack-$stage"
region="us-east-2"

out() {
  aws cloudformation describe-stacks --region "$region" --stack-name "$stack" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
need() {
  local value
  value="$(out "$1")"
  if [ -z "$value" ] || [ "$value" = "None" ]; then
    echo "Output $1 not found on $stack (deploy the stack first)" >&2
    exit 1
  fi
  echo "$value"
}
vault="$(need BackupVaultName)"
cluster_arn="$(need ClusterArn)"
role_arn="$(need BackupRoleArn)"
# AWS Backup deletes the recovery point after 14 days, the same as the daily ones (ADR 0014).
keep_days=14

# AWS Backup refuses to back up an Aurora DSQL cluster that has had no connection for a while
# (state Idle or Inactive). The deploy connects first (pnpm wake), and if the cluster is still waking
# up, a job that fails for that reason is tried again after a wait. Any other failure stops at once.
max_attempts=5
retry_wait=60
not_active='cluster is in the .(Idle|Inactive).|.Idle. or .Inactive. state'
reason=""

is_not_active() {
  printf '%s' "$1" | grep -Eiq "$not_active"
}

# Waits for one job. Returns 0 when completed, 3 when it failed because the cluster is not active
# (the reason is in $reason), and 1 for any other end.
wait_for_job() {
  local job="$1" out state message
  # Give up after 60 minutes so a stuck job can't hang a deploy forever.
  for _ in $(seq 1 240); do
    out="$(aws backup describe-backup-job --region "$region" --backup-job-id "$job" \
      --query '[State,StatusMessage]' --output text)" || {
      echo "Could not check backup job $job" >&2
      return 1
    }
    # The CLI prints the two values with a tab between them; a missing message prints None.
    state="${out%%$'\t'*}"
    message=""
    [ "$out" = "$state" ] || message="${out#*$'\t'}"
    [ "$message" != "None" ] || message=""
    case "$state" in
      COMPLETED) echo "Backup completed"; return 0 ;;
      ABORTED | FAILED)
        if is_not_active "$message"; then
          reason="$message"
          return 3
        fi
        echo "Backup job ended as $state${message:+: $message}" >&2
        return 1
        ;;
      # EXPIRED and PARTIAL are final too, and PARTIAL is not a whole recovery point.
      EXPIRED | PARTIAL) echo "Backup job ended as $state${message:+: $message}" >&2; return 1 ;;
      *) echo "State: $state"; sleep 15 ;;
    esac
  done
  echo "Gave up waiting for backup job $job after 60 minutes" >&2
  return 1
}

errors="$(mktemp)"
trap 'rm -f "$errors"' EXIT

attempt=1
while true; do
  if job="$(aws backup start-backup-job --region "$region" --backup-vault-name "$vault" \
    --resource-arn "$cluster_arn" --iam-role-arn "$role_arn" \
    --lifecycle "DeleteAfterDays=$keep_days" --query BackupJobId --output text \
    2>"$errors")"; then
    echo "Started backup job $job"
    status=0
    wait_for_job "$job" || status=$?
    [ "$status" -eq 3 ] || exit "$status"
  else
    # The job could not even be created. Only a cluster that is not active is worth trying again.
    reason="$(cat "$errors")"
    if ! is_not_active "$reason"; then
      echo "$reason" >&2
      exit 1
    fi
  fi

  if [ "$attempt" -ge "$max_attempts" ]; then
    echo "The cluster was still not active after $max_attempts attempts: $reason" >&2
    exit 1
  fi
  attempt=$((attempt + 1))
  echo "The cluster is not active yet ($reason). Waiting ${retry_wait}s, then trying again (attempt $attempt of $max_attempts)."
  sleep "$retry_wait"
done
