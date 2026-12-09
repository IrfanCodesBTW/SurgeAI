# Contributing

Thanks for helping. This repository is a deterministic flood-logistics demo; correctness and honest labelling matter more than feature count.

## Setup

```sh
make setup          # offline application + frontend dependencies
make setup-live     # optional provider adapters
make check          # lint, types, tests, production build, data validation
make dev            # API on :8000, dashboard on :5173
```

## Workflow

Read [docs/GIT_WORKFLOW.md](docs/GIT_WORKFLOW.md). In short:

1. Branch from `main`: `feat/...`, `fix/...`, `chore/...`, `docs/...`.
2. Keep one logical change per commit. Use Conventional Commits.
3. Run `make check` before every commit.
4. Stage only related files; never commit `.env`, `data-state/`, build output or credentials.
5. Open a pull request with the template and paste the real check output.

## Rules that must not regress

- The deterministic engine owns routing, stock, capacity, approvals and delivery state. Model output is advisory and schema-checked.
- Blocked directed edges stay excluded from active routes. No path means a safe hold with a reason.
- Replay is provider-free and rejects mutations.
- Never present a simulated closure as an observed road condition.
- Keep OSM attribution and the simulated-entity disclosure visible.
- Keep the dashboard usable at 1280×720 and 1440×900, keyboard-operable, and WCAG AA contrast-checked.

## Tests

- Backend: `cd backend && uv run pytest`
- Frontend: `npm --prefix frontend test`
- Full gate: `make check`
- Packaged smoke test: `make deploy && make smoke`

Add a regression test with every behavioural fix. Do not weaken lint or test settings to get green.

## Data and licences

Road topology is derived from OpenStreetMap (ODbL) and weather samples from Open-Meteo. Keep the bundled attribution files and the README acknowledgements when redistributing.
