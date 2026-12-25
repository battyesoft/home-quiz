#!/usr/bin/env bash
# Fail if under 80% of the lines this branch changes are run by tests.
# Usage: scripts/diff-coverage.sh <project-dir> [base-ref]   (run from the repo root)
# Expects <project-dir>/coverage/lcov.info. Needs diff-cover or pipx.
set -euo pipefail
dir="$1"
base="${2:-origin/main}"
report="$dir/coverage/lcov.repo.info"
# lcov paths are relative to the project; diff-cover needs them from the repo root
sed "s|^SF:|SF:$dir/|" "$dir/coverage/lcov.info" > "$report"
if command -v diff-cover >/dev/null; then tool=(diff-cover); else tool=(pipx run "diff-cover==12.0.0"); fi
"${tool[@]}" "$report" --compare-branch="$base" --fail-under=80
