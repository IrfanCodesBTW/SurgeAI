# Pull request

## Summary

Deployment readiness and GitHub-facing cleanup for Surge AI.

- Non-root, `PORT`-aware production image with a read-only Compose runtime.
- `/readyz`, production `APP_ENV`, explicit CORS, security/cache headers and tests.
- Behavioural smoke script, `make smoke`, Cloud Run + rollback documentation.
- Community files, code scanning/audit/secret-scan workflow and Dependabot.

## Why

A stranger should be able to run the demo offline, understand the limits, and deploy the same image without hidden configuration.

## Verification

- `make check`: 47 backend tests, 68 frontend tests, Ruff, mypy, build and data validation.
- Packaged smoke test (`docs/release/evidence/smoke_local.txt`): readiness, S2 flood + reroute, decisions, SSE, provider-free replay, 409 replay mutation, non-root uid 10001.
- `PORT=9000` container probe passed.
- UI evidence: `docs/screenshots/ui-*.png`, axe zero violations.

## Human steps

Cloud Run, secrets, branch protection and the GitHub Release are listed in `docs/release/HUMAN_STEPS.md`; none were executed.
