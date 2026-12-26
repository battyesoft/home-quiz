#!/usr/bin/env bash
# Decide whether anything that ships has changed since the last successful deploy.
# Prints deploy=true or deploy=false. Deploys when it cannot tell.
# Usage: scripts/needs-deploy.sh <cloud|android> <target-sha> [base-sha]
# Without base-sha it is looked up from the workflow's run history (needs GH_TOKEN).
set -euo pipefail
app=$1 target=$2 base=${3:-}

case "$app" in
  cloud)
    workflow=deploy-cloud.yml
    include='^(cloud|web)/|^\.nvmrc$'
    exclude='\.md$|\.gitignore$|\.test\.ts$|^cloud/(vitest\.config\.mts|\.env\.example)$|^web/tests/|^web/(playwright\.config\.js|Dockerfile|nginx\.conf|\.dockerignore|\.oxlintrc\.json)$'
    ;;
  android)
    workflow=deploy-android.yml
    include='^flutter_app/'
    exclude='\.md$|\.gitignore$|^flutter_app/(test|integration_test|web|ios|linux|macos|windows)/|^flutter_app/(analysis_options\.yaml|\.metadata|Dockerfile\.web|nginx-flutter\.conf)$'
    ;;
  *) echo "unknown app: $app" >&2; exit 2 ;;
esac

if [ -z "$base" ]; then
  # Run titles end in the deployed commit (see run-name). Older runs fall back to headSha.
  runs=$(gh run list --workflow "$workflow" --branch main --status success --limit 30 \
    --json displayTitle,headSha \
    --jq '.[] | (.displayTitle | capture("(?<s>[0-9a-f]{40})$").s) // .headSha') || runs=''
  for sha in $runs; do
    if git merge-base --is-ancestor "$sha" "$target" 2>/dev/null; then base=$sha; break; fi
  done
fi

if [ -z "$base" ]; then
  echo "No earlier successful deploy found" >&2
  echo "deploy=true"
  exit 0
fi

changed=$(git diff --name-only --no-renames "$base" "$target" | grep -E "$include" | grep -vE "$exclude" || true)
if [ -n "$changed" ]; then
  printf 'Changes since %s that ship:\n%s\n' "$base" "$changed" >&2
  echo "deploy=true"
else
  echo "Nothing that ships has changed since $base" >&2
  echo "deploy=false"
fi
