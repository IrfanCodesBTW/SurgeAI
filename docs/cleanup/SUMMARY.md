# Cleanup summary

## Before / after

| Metric | Before | After |
| --- | ---: | ---: |
| Tracked files | 287 | 285 |
| Tracked bytes | 46.0 MB | 45.1 MB |
| Production image `/app` | 59 MB | 58 MB |
| Production image files in `/app` | 1,351 | 1,319 |
| Image (docker images) | 347 MB | 347 MB |
| Frontend `dist` | 620 KB | 620 KB |
| Root entries (tracked + local) | 29 | 26 |
| Tests, docs, seed, dev scripts in image | present | absent |

The image size is dominated by the 347 MB base (`uv:python3.12-bookworm-slim` plus the Python environment). The runtime data (36 MB) is required: graph, map geometry, weather and the replay. Removing tests/seed/docs/dev scripts reduced `/app` by ~1 MB and 32 files; it cannot shrink much further without changing the data format or runtime, which is out of scope for a cleanup.

## Removed

- Two unreferenced screenshots (875 KB): `deployment-replay-1280x720.png`, `vercel-split-1280x720.png`.
- `axe-core` devDependency (unused; axe was run from a temporary browser injection).
- Tests, seed data, raw weather, dev scripts and docs from the production image.
- Local generated caches and `data-state/` (ignored).

## Added

- `scripts/clean_check.py`: fails on tracked artefacts, `.env`, databases, caches, unexpected root entries, or unallowlisted files over 1 MB.
- `docs/cleanup/large-file-allowlist.txt` for the four runtime data files.
- `make clean-check`, a CI hygiene step, and pre-commit trailing-whitespace/EOF/large-file hooks.
- `geojson` as an explicit dev dependency (type import that was previously unlisted).

## Kept (and why)

- `data/graph/*`, `data/replay/S2.jsonl`, `data/weather/musi_hourly.json`: read at runtime; removing them breaks S2, replay or the map.
- `data/seed`, raw weather, tests, scripts and docs: needed to develop, test, regenerate and understand the project, but excluded from the image.
- Lockfiles, workflows, Dockerfile, Compose and deploy configs: required by `make check`, CI and deployment.
- Third-party package payload in `.venv`: pruning it is brittle and saves under 1 MB.

## Verification

- `make check` green: 53 backend tests, 68 frontend tests, Ruff, mypy, build, data check, clean-check.
- `test_bound_s2` still asserts **209,936 ms**, the same closures and detour.
- Replay validation unchanged: **527 events, 262 snapshots, final 260,906 ms**.
- Replay SHA-256 unchanged: `d0f09010…be4345`.
- Clean image builds, runs as **uid 10001**, `/readyz` and the full smoke test pass.
