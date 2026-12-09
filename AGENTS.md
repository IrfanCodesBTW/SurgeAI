# Surge AI agent instructions

## Scope and sources

Surge AI is a college flood logistics demo. The current brief records later decisions that supersede the preserved [master prompt](docs/planning/MASTER_PROMPT.md). Use [the provider override](docs/14_PROVIDER_OVERRIDE.md), [the PRD](docs/01_PRD.md), [data contracts](docs/04_DATA_CONTRACTS.md), and [API spec](docs/05_API_SPEC.md) for implementation. Use [the research note](docs/planning/Surge%20AI%20Research%20and%20API%20Requirements.md) and evidence in each spec to challenge a proposal. Resolve conflicts in the owning spec and update its consumers.

- Phase 0 and 0.5 create specs, schemas, and skeletons. Wait for the user to say `GO` at the audit checkpoint before Phase 1 or application code.
- After `GO`, work in phase order and use the documented defaults for routine gaps. Each phase ends with its checks, real output in `docs/reports/phase_N.md`, and a local commit named `phase N: <summary>`.
- Code contains the rules for routing, time, stock, capacity, and approval. Model outputs are advisory, schema validated, and bounded by those rules. Agents communicate over typed events.
- Never expose credentials, label fallback as live, present a simulated closure as an observed road condition, or claim unrun checks passed. Keep changes focused, typed, and readable.

## Stack and folders

- `backend/app` uses Python 3.12, FastAPI, Pydantic, SQLite, OSMnx, NetworkX, Shapely, and Google ADK. Groq is the primary live provider; Command Code DeepSeek is the automatic secondary; direct Gemini remains the separate judging path. Offline execution uses deterministic rules.
- `frontend/src` uses React, Vite, TypeScript, Tailwind, and Leaflet. The event feed uses SSE and the offline map uses locally bundled attributed data.
- `data/{graph,weather,seed,replay}` holds attributed graph and weather inputs, simulated entities and versions, and recorded runs.
- `docs` holds specs, phase reports, screenshots, and exported diagrams.

## Work ownership

Codex GPT‑6.2 Sol with Medium reasoning owns contracts, domain invariants, integration, review, and release checks. Codex subagents use the same settings and take independent work after interfaces are defined. OpenCode uses the Command Code Provider API with `deepseek/deepseek-v4.1-flash` for bounded tasks. Confirm the provider before assigning the first ticket.

A ticket lists its checkout, allowed files, relevant contract, required patch, and acceptance commands. Review evidence against the shared contracts before merging. Keep the model credentials in provider configuration and backend secrets.

## Phase 1 command contract

| Command | Expected behavior when implemented |
| --- | --- |
| `make setup` | Install pinned Python and frontend dependencies. |
| `make dev` | Start local FastAPI and Vite. |
| `make test` | Run backend and frontend tests. |
| `make check` | Run lint, type checks, and tests. |
| `make record` | Record a selected scenario replay. |
| `make demo` | Start the app with local replay assets and open the dashboard. |

## Done

- The full requirements map to passing tests, demo steps, and phase reports.
- A live flood run succeeds with DeepSeek and a second succeeds with Gemini. The feed traces each actual model response. A separate offline replay works with networking disabled.
- Active routes exclude blocked directed edges. With no path, preserve a safe hold and expose the reason. Inventory and approvals stay correct across duplicate requests.
- Deliver the 1280×720 dashboard, verified clean-clone quickstart, rehearsed three-minute demo, and course submission. Label data sources and simulated entities.

<!-- git-first-development:begin -->
## Git-first development

Read [the contribution workflow](docs/GIT_WORKFLOW.md) before making repository changes. Preserve the existing phase gates. Develop on a descriptive branch, commit validated units as they land, and keep each phase report with its evidence. Stage only related files and leave credentials in the ignored local environment. Confirm authorization and branch policy before remote writes.
<!-- git-first-development:end -->
