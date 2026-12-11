#!/usr/bin/env bash
# H-07: only repository admins (the owner) may create, move or delete `v*` tags, because pushing one
# deploys prod. Applies scripts/tag-ruleset.json; safe to run again after editing that file.
# (Bypass actor 5 is GitHub's built-in admin role.)
# Usage: bash scripts/protect-tags.sh [owner/repo]
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"
repo="${1:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"
name=$(node -p "require('./tag-ruleset.json').name")

id=$(gh api "repos/${repo}/rulesets" --jq ".[] | select(.target == \"tag\" and .name == \"${name}\") | .id")
if [ -z "$id" ]; then
  gh api -X POST "repos/${repo}/rulesets" --input tag-ruleset.json --silent
else
  gh api -X PUT "repos/${repo}/rulesets/${id}" --input tag-ruleset.json --silent
fi
echo "Protected v* tags on ${repo} (ruleset \"${name}\")"
