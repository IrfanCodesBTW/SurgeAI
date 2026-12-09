# Repository cleanup rules

## What belongs where

| Location | Purpose | In production image |
| --- | --- | --- |
| `backend/app` | Runtime API, engine, agents | Yes |
| `backend/tests` | Test suite | No |
| `backend/pyproject.toml`, `uv.lock` | Dependency source of truth | Yes (metadata/lock) |
| `frontend/src`, `public`, configs | Dashboard source | No (only `dist`) |
| `data/graph` | GraphML, map GeoJSON, manifest | Yes |
| `data/weather/musi_hourly.json` | Runtime weather samples | Yes |
| `data/weather/*` other, `data/seed` | Generation/validation inputs | No |
| `data/replay` | Recorded S2 transcript | Yes |
| `scripts` | Dev, generation, smoke, hygiene | No |
| `docs` | Specs, reports, evidence | No |
| `.github` | CI and repository automation | No |

## Regenerating data

- Recording: `make record` (writes `data/replay/S2.jsonl`).
- Data validation: `make data-check`.
- Graph/weather generation is documented in `data/graph/README.md` and `data/weather/README.md`; the generated files are committed because the demo must run offline.

## Rules

- Keep runtime data out of the large-file gate through `docs/cleanup/large-file-allowlist.txt`; never add general artefacts there.
- Run `make clean-check` before pushing. It fails on tracked `.env`, databases, caches, build output, unexpected root entries and unallowlisted files over 1 MB.
- Do not delete replay, seeds, lockfiles, tests, CI or deploy files without recorded evidence.
- Keep `.dockerignore` consistent: if a path is development-only, exclude it from the image.
- No secrets in the repository; use `.env` locally and the platform secret store in deployment.
