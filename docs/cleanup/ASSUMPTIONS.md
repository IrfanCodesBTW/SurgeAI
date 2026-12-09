# Assumptions

- Runtime data is defined by code paths that open files: the Hyderabad GraphML, `roads.geojson`, `data/graph/manifest.json`, `data/weather/musi_hourly.json` and `data/replay/*.jsonl`. Everything else under `data/` is development input.
- The production image serves both the API and the compiled frontend; the README is kept only because `backend/pyproject.toml` declares it as the project readme and `uv` reads metadata.
- `axe-core` is not needed at build or test time; the accessibility audit is recorded as evidence and was produced with a temporary browser injection.
- `geojson` was already imported as a type but not declared; declaring it is the correct fix rather than removing the import.
- Generated state (`data-state/`, `data/*.sqlite`) is local and ignored; deleting it only resets the local demo.
- The 1 MB threshold excludes the four allowlisted runtime data files. Documentary evidence under 1 MB stays in the repo.
- No behaviour, API contract, scenario, replay or test was changed.
