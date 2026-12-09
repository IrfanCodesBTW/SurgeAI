# Surge AI

[![CI](https://github.com/IrfanCodesBTW/SurgeAI/actions/workflows/ci.yml/badge.svg)](https://github.com/IrfanCodesBTW/SurgeAI/actions/workflows/ci.yml)
[![Security](https://github.com/IrfanCodesBTW/SurgeAI/actions/workflows/security.yml/badge.svg)](https://github.com/IrfanCodesBTW/SurgeAI/actions/workflows/security.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-0F1A2E.svg)](LICENSE)
[![Python 3.12](https://img.shields.io/badge/python-3.12-1D4ED8.svg)](backend/pyproject.toml)
[![Node 22.12+](https://img.shields.io/badge/node-22.12%2B-137A4B.svg)](frontend/package.json)

Surge AI is a college flood-logistics demo for coordinating simulated relief deliveries across a supplier network near Hyderabad. A deterministic engine owns routing, inventory, capacity, approvals and delivery state, and excludes exact blocked directed road edges from every route. Five role narrators (Hazard, Fleet, Supplier, Route, Dispatcher) explain decisions that are already validated, through a bounded, schema-checked model layer that cannot change state. The judged hero scenario closes a real Musi bridge binding and commits a verified detour.

Road topology and weather are attributed inputs. Suppliers, camps, vehicles, fleets, and demonstrated hazards are simulated. Injected closures are scenario events, not observed road conditions.

![Surge AI operations dashboard at the S2 bridge closure](docs/assets/surge-ai-s2-1280x720.png)

## Try it in 2 minutes (offline, no keys)

```sh
make setup
make dev
```

Open http://127.0.0.1:5173, keep **S2 — Flood the bridge**, choose **Offline simulation** or **Recorded replay**, press **Start**, then **Play**. Flood the bridge from the road picker (or press **Flood this road** after selecting it) and watch the deterministic detour, decisions and approvals. Offline simulation and replay need no provider key.

## Deploy in 15 minutes

```sh
make deploy     # build the image, start the same-origin service, open :8000
make smoke      # readiness, S2 reroute, SSE, provider-free replay
```

The container runs as a non-root user, honours `PORT`, and is ready for Cloud Run. The dashboard can also run on Vercel against a Render or Cloud Run API; apply the included `render.yaml` and set `VITE_API_BASE_URL` on Vercel. See [deployment](docs/DEPLOYMENT.md), [Render](docs/RENDER.md) and [Vercel](docs/VERCEL.md) for the split deploy, SQLite/SSE caveats and rollback.

## What is implemented

- FastAPI API with idempotent commands, authoritative state snapshots, decisions, metrics, local road geometry, and durable SSE.
- SQLite state/journal with a global event cursor, command receipts, decisions, an active-run pointer, and atomic state + event commits.
- Deterministic S1–S5 scenarios using integer simulation milliseconds, exact keyed edges, stock reservations, capacity checks, approval gating, and committed delivery effects.
- A bound S2 over the cached Hyderabad graph: the truck pauses at the bridge approach, the selected closure blocks the full directed bridge group, and routing commits the manifest detour.
- Hazard, Fleet, Supplier, Route, and Dispatcher roles with bounded live explanation. The Gemini judging profile is preselected when `GOOGLE_API_KEY` is configured; Groq Qwen 3.8 27B remains the demo default and Command Code DeepSeek V4.1 Flash the automatic secondary. Gemini requests use ADK with a response schema. Failed/invalid model output is labeled fallback and cannot change a validated decision.
- React, TypeScript, Tailwind, and Leaflet dashboard with a local vector map, keyed road picker, flood control, decision feed, approval panel, scorecard, provenance, replay policy, and reconnect recovery.
- JSONL recording for the bound S2 and a replay mode that validates the recording, makes no provider calls, and blocks state-changing controls.

## Project documents

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) · [Deployment](docs/DEPLOYMENT.md) · [Operations](docs/OPERATIONS.md)

## Requirements

- Python 3.12 through [uv](https://docs.astral.sh/uv/)
- Node 22.12 or newer with npm

## Local setup

```sh
make setup
make check
make dev
```

`make setup` installs the offline application dependencies and frontend lockfile. The optional live provider stack is separate:

```sh
make setup-live
```

The dashboard runs at http://127.0.0.1:5173 and proxies root API paths to http://127.0.0.1:8000. `make demo` starts the API/dashboard and attempts to open the dashboard.

## Live providers

Copy `.env.example` to `.env` and set `GROQ_API_KEY` and `COMMAND_CODE_API_KEY`; set `GOOGLE_API_KEY` for the separate Gemini judging path. Never put credentials in Vite variables or commit `.env`.

```sh
make preflight
```

The preflight checks Groq, Command Code DeepSeek through ADK, and direct Gemini separately, validates the structured response, and reports only safe metadata. All three paths passed on this machine; Gemini reported `gemini-3.5-flash-lite` for the configured alias.

## Production deployment

```sh
cp .env.example .env
make deploy
```

The frontend is compiled into the FastAPI image and served same-origin at `http://127.0.0.1:8000`. SQLite persists in `data-state/`; provider keys stay in `.env`. See [deployment](docs/DEPLOYMENT.md).

## Modes

| Mode | Behavior |
| --- | --- |
| `live_groq` | Primary Groq Qwen 3.8 27B narration; Command Code DeepSeek is the automatic secondary |
| `live_deepseek` | Command Code DeepSeek V4.1 Flash-only comparison mode |
| `live_gemini` | Direct Google Gemini narration through the ADK judging path |
| `offline_sim` | Fully interactive deterministic simulation with local data and no external calls |
| `replay` | Validated local recording with playback controls and state mutations disabled |

## Demo flow

1. Start `S2 · Flood the bridge` in offline or an available live mode.
2. Play to the bridge-approach milestone.
3. Select the bridge edge and use **Flood this road**.
4. Inspect the blocked group, previous route, replacement route, decision provenance, and before/after scorecard.
5. Resume the truck, then add medical demand after delivery to exercise the ₹50,000 approval gate.
6. Approve or reject the pending order and inspect the stock/dispatch result.
7. Repeat with the other live mode, or record/replay the deterministic S2.

## Verification

```sh
make check
make record
```

`make check` runs the uv lock check, Ruff, mypy, backend tests, frontend type check/tests, production build, and offline data validation. Current backend tests cover S1–S5, the bound S2 detour, approvals, idempotency, SSE, routing, fallback provenance, and data integrity. Frontend tests cover reducers, SSE, permissions, formatting, roads, badges, API contract, and approval behavior.

## Quality and evidence

- [Round 1 audit](docs/audit/GRADE_round_1.md) records the independent seven-parameter review and the fixes it motivated.
- [Browser accessibility audit](docs/reports/ui-axe.json): axe-core 4.11.0, WCAG 2.0/2.1 A/AA, zero violations on the production build at 1280×720.
- [Phase reports](docs/reports) contain the command output and screenshots for each build phase.
- `make check` runs lock verification, Ruff, mypy, 43 backend tests, 64 frontend tests, the production build, and offline data validation.
- `scripts/check_claims.sh` fails if documentation reintroduces agent or bus claims the code does not implement.

## Documents

- [Build plan](docs/10_BUILD_PLAN.md)
- [Architecture](docs/02_ARCHITECTURE.md)
- [API](docs/05_API_SPEC.md)
- [UI](docs/07_UI_SPEC.md)
- [Scenarios](docs/06_SCENARIOS.md)
- [Verification plan](docs/08_TEST_PLAN.md)
- [Phase reports](docs/reports)
- [Git workflow](docs/GIT_WORKFLOW.md)
- [API research and requirements](docs/planning/Surge%20AI%20Research%20and%20API%20Requirements.md)

## Limits

Real supplier, payment, dispatch, mobile, authentication, and official incident feeds are outside this demonstration. The real graph contains mapped directions and assumed profile speeds; turn restrictions, clearance, traffic, and flood depth are not verified. The real graph has no parallel key pair, so the key-0/key-1 reroute proof lives in the synthetic acceptance fixture; the bound S2 uses the four-edge bridge group and manifest detour.
