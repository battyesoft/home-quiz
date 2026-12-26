# Instructions for coding agents

## Pull requests
- Work on a branch and open a PR. Never merge one: the owner approves and merges.
- One change per PR, linked to its issue.

## Tests
- **Bug fix:** write a test that fails first, then fix the bug. Show the failure in the PR.
- **New feature:** add a test for each "Done when" item in the issue.
- **Changed behaviour:** update the existing tests to match.
- Never delete, skip or loosen a test to get a pass. If a test is wrong, say why in the PR.
- CI fails a PR when under 80% of its changed lines in `cloud/src` or `flutter_app/lib` are run by tests.
  Coverage shows a line ran, not that its result was checked: assert the behaviour.
- Only the owner adds the `low-coverage-ok` label.

| Changed | Test goes in | Run |
|---|---|---|
| `cloud/src` | `cloud/src/*.test.ts` | `cd cloud && npx vitest run --coverage` |
| `flutter_app/lib` | `flutter_app/test/` | `scripts/flutter-coverage.sh` |
| Player journeys (join, answer, reconnect) | `flutter_app/integration_test/` | `cd flutter_app && flutter test integration_test --dart-define=SERVER_URL=http://10.0.2.2:8787` (emulator and Worker running) |
| `web/src` | `web/tests/*.spec.js` | `cd web && npx playwright test` (Worker running on 8787) |

After the first two, check changed-line coverage with `scripts/diff-coverage.sh cloud` or
`scripts/diff-coverage.sh flutter_app`. Web code has no coverage gate, so the rules above matter more there.

## Documentation
If setup, behaviour or architecture changes, update README, CONTRIBUTING or `docs/` in the same PR.

## Deploying
Cloudflare environments do not inherit bindings. Anything added at the top level of
`cloud/wrangler.json` must also be added under `env.staging` and `env.production`.
PR checks do not run the deploy workflows.
