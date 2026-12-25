#!/usr/bin/env bash
# Run Flutter tests with coverage. Imports every file in lib/ so that untested
# files show as 0% instead of being left out of the report.
set -euo pipefail
cd "$(dirname "$0")/../flutter_app"
all=test/zz_all_imports_test.dart
trap 'rm -f "$all"' EXIT
{
  find lib -name '*.dart' | sort | awk '{sub(/^lib\//,""); printf "import '\''package:home_quiz/%s'\'' as i%d;\n", $0, NR}'
  echo 'void main() {}'
} > "$all"
flutter test --coverage
