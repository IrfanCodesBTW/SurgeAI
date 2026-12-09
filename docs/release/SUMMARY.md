# Release summary

## What changed

- The product is now **Surge AI** (renamed from ReliefSwarm) across the app, package names, container service and docs.
- The dashboard is a full-bleed, light "floating operations" layout replacing the dark grid: map-first, context-aware truck/camp/road cards, Live/Risk/Routes layers, camp coverage, compact scorecard, decision dock, provenance popover and locally bundled fonts.
- Replay consumes committed per-tick snapshots and event envelopes; it makes no provider calls and rejects mutations.
- Production hardening: `/readyz`, `APP_ENV`, explicit CORS, security headers, non-root UID 10001, `PORT` support and a read-only Compose runtime.
- Deployment tooling: `scripts/smoke.sh` (also usable against Cloud Run), `make smoke`, `make reset-state`, Cloud Run instructions and rollback notes.
- Community and automation files: MIT licence, security policy, contribution guide, changelog, issue/PR templates, CodeQL/audit/secret-scan workflow and Dependabot.

## Evidence

- `make check`: Ruff, mypy, 47 backend tests, 68 frontend tests, production build and data validation — passing.
- Packaged container smoke test: `docs/release/evidence/smoke_local.txt` (readiness, shell, state, S2 flood + reroute, decisions, SSE, provider-free replay, 409 replay mutation, non-root uid 10001).
- UI screenshots and axe result: `docs/screenshots/ui-*.png`, `docs/reports/ui-axe.json`.
- Clean-clone, packaged-replay and CI evidence from the Phase 8–9 work: `docs/reports/phase9-*.txt|json`.

## Remaining human steps

See [HUMAN_STEPS.md](HUMAN_STEPS.md). Cloud Run, secret creation, branch protection, WIF and the GitHub Release require your accounts. Nothing in this branch has been deployed.

## Known limits

- SQLite is ephemeral on Cloud Run; use `--max-instances=1` for the demo and treat state as re-creatable.
- Live providers depend on your keys and quotas; offline simulation and replay need none.
- The dashboard's map has roads only (no water or park polygons) because the bundled GeoJSON contains road lines.
- Browser frame pacing at 20×, the keyboard-only S2 rehearsal and the final 3-minute/90-second rehearsals remain open.
