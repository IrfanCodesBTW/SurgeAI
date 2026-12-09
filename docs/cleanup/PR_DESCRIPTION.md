# Pull request

## Summary

Repository and production-image cleanup with evidence and a re-clutter gate.

- Removed two unreferenced screenshots and the unused `axe-core` dev dependency; declared the already-used `geojson` type dependency.
- Excluded tests, seed data, raw weather, dev scripts and docs from the production image; only runtime app and data are copied.
- Added `scripts/clean_check.py`, a 1 MB allowlist, `make clean-check`, a CI hygiene step and pre-commit hooks.
- Documented classification, history findings, assumptions, trade-offs and human steps under `docs/cleanup/`.

## Verification

- `make check` (includes `clean-check`): **65 backend tests, 69 frontend tests**, Ruff, mypy, build, data check.
- S2 fingerprint unchanged: **209,936 ms**, same closures and detour.
- Replay: 527 events / 262 snapshots / 260,906 ms; SHA-256 unchanged.
- Clean image: builds, runs as **uid 10001**, `/readyz` and the full smoke test pass; tests/docs/scripts/seed absent.
- Before/after: tracked 287 → 285 files; `/app` 59 → 58 MB, 1,351 → 1,319 files. Image total remains 347 MB because of the base image.

## Checklist

- [x] Every removal has evidence in `docs/cleanup/CLASSIFICATION.md`.
- [x] Runtime data, replay, seeds, lockfiles, tests and CI kept.
- [x] No secrets or history rewrite.
- [x] `make check` and image smoke green.
- [ ] Human: review, push, PR and re-deploy.
