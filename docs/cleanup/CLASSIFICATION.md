# Cleanup classification

Evidence was collected with `git grep`, `knip`, runtime import checks, the Docker build contents, and the test suite. Anything without proof was kept.

| Path | Size | Class | Evidence | Action |
| --- | --- | --- | --- | --- |
| `frontend/public/axe.min.js` | — | DELETE (already absent) | Not tracked; not in `dist/`; no references; axe ran from a temporary injection | None needed (already gone) |
| `backend/app/bus/` | — | DELETE (already absent) | No tracked files; `git grep "app.bus"` empty | None needed |
| `surgeai_mode`, `validate_facts_json` | — | DELETE (already removed) | `git grep` only finds the audit note saying they were removed | None needed |
| `data/graph/hyderabad-musi.graphml` | 20 MB | KEEP | Opened by `Engine._graph` / `load_graphml` at runtime; `test_bound_s2` | Shipped in image |
| `data/graph/roads.geojson` | 11 MB | KEEP | `GET /map/roads` reads it; dashboard map | Shipped in image |
| `data/graph/manifest.json` | 7 KB | KEEP | Runtime S2 closure/detour lookup | Shipped in image |
| `data/replay/S2.jsonl` | 5.1 MB | KEEP | `validate_recording` and replay mode | Shipped in image |
| `data/weather/musi_hourly.json` | 16 KB | KEEP | `Engine._observation` reads it | Shipped in image |
| `data/seed/*`, `data/weather/open_meteo_musi_raw.json`, `provenance.json`, weather README | 64 KB | KEEP-REPO-ONLY | Used by `validate_data` / provenance docs only | Excluded from image |
| `backend/tests/` | 96 KB | KEEP-REPO-ONLY | Test runner only | Excluded from image |
| `scripts/` | 100 KB | KEEP-REPO-ONLY | Makefile/dev/ops only | Excluded from image |
| `docs/` (specs, reports, audit, screenshots) | 23 MB | KEEP-REPO-ONLY | Human evidence | Excluded from image |
| `docs/screenshots/deployment-replay-1280x720.png` | 220 KB | DELETE | Zero references in tracked text (script check) | Removed |
| `docs/screenshots/vercel-split-1280x720.png` | 655 KB | DELETE | Zero references; superseded by `vercel-render-deployed` | Removed |
| `docs/screenshots/*` (other) | 3.7 MB | KEEP | Referenced by README/reports | Kept |
| `docs/audit/evidence/round2/axe-*.json` | 1.6 MB | KEEP | Audit evidence referenced by the report | Kept |
| `docs/planning/*` | 900 KB | KEEP | Preserved brief/research/master prompt | Already moved from root |
| `axe-core` (devDependency) | — | DELETE | `knip --dependencies` reports it unused; no source import | `npm uninstall` |
| `geojson` | — | ADD (dev) | `MapView.tsx` imports the type; `knip` flagged it unlisted | `npm install -D` |
| lockfiles (`uv.lock`, `package-lock.json`) | 328 KB | KEEP | Required by `make check`, Docker, CI | Kept |
| `.env`, `data-state/`, caches, `dist/`, `node_modules/` | — | IGNORE | Ignored/generated; `.env` left untouched for local runs | Ignored |
| `backend/.venv` tests inside the image (networkx) | ~632 KB | KEEP | Third-party package payload; pruning is brittle and low value | Kept |
| `README.md` in image | 20 KB | KEEP | `pyproject.toml` declares it as the project readme; `uv` reads metadata | Kept |
| `Dockerfile`, `docker-compose.yml`, `render.yaml`, `vercel.json` | 5 KB | KEEP | Build/deploy entry points | Kept |
| `.github/workflows/*` | 12 KB | KEEP | CI, security, image verification | Kept |

## Actions taken

- Deleted 2 unreferenced screenshots (875 KB).
- Removed the unused `axe-core` dev dependency; made the existing `geojson` type import an explicit dev dependency.
- Excluded tests, seed data, raw weather, dev scripts and docs from the production image; copied only runtime data.
- Added `scripts/clean_check.py`, a large-file allowlist, a Makefile target, a CI step and pre-commit hooks.
- Removed local generated caches and `data-state/` (ignored, regenerable).

## Deliberately kept

- All runtime data, replay, lockfiles, tests, CI, compose and deploy files.
- Large audit evidence and screenshots referenced by reports.
- Third-party test files inside the installed Python packages.
