# MASTER PROMPT — Autonomous Emergency Response & Supply Chain Logistics Swarm

> Paste this whole file into your agentic IDE (Cursor / Windsurf / OpenCode / AntiGravity / Claude Code) as the first message, or save it as `MASTER_PROMPT.md` in an empty repo and say: *"Read MASTER_PROMPT.md fully and execute it phase by phase."*

---

## 0. ROLE AND OPERATING RULES

You are a senior engineer and technical architect building a hackathon-grade but production-quality demo. You work **spec first, code second**.

**Non-negotiable rules**

1. **Do NOT write application code until Phase 0 (spec generation) and Phase 0.5 (consistency audit) are complete.** Only documents, schemas and folder skeletons are allowed before that gate.
2. **Never ask me questions mid-build.** If something is unknown, choose the most reasonable default, write it to `docs/00_ASSUMPTIONS.md`, and continue. I will correct assumptions at the Phase 0.5 checkpoint.
3. **One human checkpoint only:** after Phase 0.5, print a summary and **STOP**. Wait for me to reply `GO`. After `GO`, run Phases 1 to 9 without stopping unless a blocker is truly unresolvable.
4. **Never fabricate results.** Any claim like "tests pass" or "route avoids hazard" must come from a command you actually ran. Paste the real output into the phase report.
5. **Every phase ends with:** (a) tests run, (b) a short `docs/reports/phase_N.md` report, (c) a git commit `phase N: <summary>`.
6. **Prefer deterministic code for facts, LLMs for judgement.** Routing, inventory arithmetic, capacity checks and assignment are plain code. LLMs are used for classifying messy situations, choosing between trade-offs, and writing plain-language explanations.
7. **Everything must degrade gracefully.** If an LLM call, weather API or routing call fails, the system falls back to cached data or a deterministic rule and logs that it did.
8. **No secrets in the repo.** Keys come from `.env` (provide `.env.example`).
9. **Verify before using any library or API you are not 100% sure about.** Check its current official docs (especially Google ADK / Gemini SDK, Open-Meteo, osmnx) rather than relying on memory.
10. Keep files focused (aim for under ~300 lines per source file), typed, and commented where the reasoning is non-obvious.

---

## 1. PROJECT CONTEXT

**Source challenge (from a college Google Developers course):**

> Develop an AI-powered emergency response and supply chain coordination platform that helps manage the distribution of essential supplies during emergencies. The system should continuously monitor weather conditions and vehicle locations, identify available supplies from regional suppliers, determine safe delivery routes around affected areas, and autonomously coordinate relief orders and deliveries through a collaborative network of specialised AI agents.

**Domain tags:** Emergency Management, Supply Chain Logistics, Resource Optimisation, Multi-Agent Collaboration.

**Product name (working):** `ReliefSwarm`

**One-line pitch:** *A live map where specialised AI agents watch a flood, find supplies, plan safe routes, place orders and dispatch trucks, and re-plan on their own the moment conditions change, with a plain-language reason for every decision.*

**What judges must be able to see in 3 minutes**

1. Agents operating without a human clicking through steps.
2. A disaster event happening (a road floods).
3. The system noticing, re-planning, and re-routing in real time.
4. A visible, human-readable reason for each decision.
5. Measurable improvement (scorecard) and a safety control (human approval on large orders).

**The "wow" moment (the whole project is designed around this):** I click **"Flood this road"** on the map. Within seconds the Hazard agent flags it, the Route agent finds the affected vehicles, the Dispatcher re-plans, vehicles visibly re-route on the map, and the Agent Feed explains why. The Scorecard shows before and after.

---

## 2. SCOPE

### In scope (MVP, must ship)
- Bounded real-world study area (see §4) with a real road network (OpenStreetMap).
- Live or cached **weather** (Open-Meteo) turned into **hazard zones**.
- Simulated **fleet** of vehicles moving along real roads.
- Simulated **regional suppliers** with inventory, plus **relief camps** with demand and priority.
- **5 collaborating agents** + an event bus (see §5).
- **Scenario engine** with injectable events (flood road, supplier stock-out, vehicle breakdown, new demand).
- **Web dashboard**: map, agent feed, orders and approvals, scorecard, scenario controls.
- **Human approval gate** for orders above a threshold.
- **Deterministic replay mode** for reliable demos (no external calls).
- Tests, README, architecture diagram, demo script.

### Stretch (only after MVP is fully green)
- Voice or phone intake of a blocked-road report (feeds the Hazard agent as a new event source).
- Natural-language "Ask the swarm" box.
- Multi-region view; export of a situation report as PDF.

### Out of scope
- Real payments, real supplier integrations, real dispatch of vehicles.
- Auth and multi-user accounts.
- Mobile app.

---

## 3. TECH STACK (decided; deviate only if a blocker is documented)

| Layer | Choice | Notes |
|---|---|---|
| Backend | Python 3.11+, FastAPI, Pydantic v2, uvicorn | Async; typed models are the source of truth for contracts |
| Agent runtime | **`AgentRuntime` interface** with two implementations: (1) **Google ADK + Gemini** if available and working, (2) a lightweight custom orchestrator | The course is Google-flavoured, so prefer ADK. The interface keeps us unblocked if ADK is awkward. |
| LLM | Gemini (free tier via API key) behind an `LLMClient` interface, with a `ScriptedLLM` offline fallback that returns pre-written, scenario-appropriate responses | The fallback is what makes demos reliable |
| Routing | `osmnx` + `networkx`, graph **pre-downloaded once** and saved to `data/graph/area.graphml` | No live routing API calls at demo time |
| Assignment / optimisation | `scipy.optimize.linear_sum_assignment` or a greedy + local-search solver | Deterministic, explainable |
| Weather | Open-Meteo forecast API (no key) with cached fixtures in `data/weather/` | Cached copy is used in replay mode |
| Geo | `shapely`, `geopandas` (optional) | Hazard polygons ∩ road edges |
| Storage | SQLite via SQLModel or plain `sqlite3`; JSONL event log | Single file, zero setup |
| Realtime | Server-Sent Events (SSE) from FastAPI | Simpler than WebSockets; one-way stream is enough |
| Frontend | React + Vite + TypeScript + Tailwind + Leaflet (`react-leaflet`) | Dark, clean, map-first UI |
| Tests | `pytest`, `pytest-asyncio`, `httpx`; frontend: Vitest for logic, Playwright optional | |
| Tooling | `ruff`, `mypy` (or pyright), `pre-commit` optional, `docker-compose.yml` optional | |

---

## 4. STUDY AREA AND DATA

**Area:** choose a bounding box of roughly 8 to 12 km across that contains a river or low-lying flood-prone corridor in or near **Hyderabad, Telangana, India** (for example the Musi River corridor). Pick it, record the exact bbox in `docs/00_ASSUMPTIONS.md`, and keep the graph small enough to load in under 3 seconds.

**Data sources**
- **Roads:** OpenStreetMap via `osmnx`, `network_type="drive"`. Save once, commit the `.graphml` so the project works offline.
- **Weather:** Open-Meteo hourly precipitation, rain probability and wind for points inside the bbox. Cache responses.
- **Flood zones:** derived, not downloaded. Hazard polygons are built from (a) rainfall thresholds near low-lying road edges and (b) scenario-injected events. Low-lying approximation: use edges near the river or a simple elevation proxy if easily available; otherwise define a handful of hand-authored flood-prone polygons and label them clearly as simulated.
- **Suppliers, camps, vehicles:** **simulated but realistic**, seeded from `data/seed/*.json`. Name them plausibly, place them on real nodes of the graph, and label every simulated entity with `"simulated": true`. The UI footer must say *"Weather and roads are real data. Suppliers, vehicles and camps are simulated."*

**Seed data minimums**
- 4 to 6 suppliers across the bbox, each with stock of: `drinking_water` (litres), `food_kits`, `medical_kits`, `blankets`.
- 5 to 8 relief camps with population, needs per item, and a priority from 1 (critical) to 3.
- 6 to 10 vehicles with capacity per item class, speed, status, and home depot.
- Seeds must produce a scenario where **total supply is just barely enough**, so stock-outs and trade-offs are real.

---

## 5. SYSTEM DESIGN (the contract the specs must elaborate)

### 5.1 Agents

| Agent | Owns | Deterministic tools | LLM used for | Emits events |
|---|---|---|---|---|
| **HazardAgent** | Danger map | `fetch_weather`, `build_hazard_zones`, `edges_in_zone` | Classify severity from weather plus context; write the hazard summary | `HazardUpdated`, `RoadBlocked`, `RoadCleared` |
| **FleetAgent** | Vehicle state | `get_vehicles`, `update_position`, `vehicle_capacity` | Flag anomalies (stalled, off-route) and explain them | `VehicleMoved`, `VehicleBreakdown`, `VehicleAvailable` |
| **SupplierAgent** | Inventory view | `get_inventory`, `reserve_stock`, `rank_suppliers` | Choose among near-equal suppliers; handle partial fills with a rationale | `StockUpdated`, `StockOut`, `OrderQuoted` |
| **RouteAgent** | Safe paths | `shortest_safe_path`, `eta`, `path_violates_hazard` | Explain why a route was chosen over alternatives | `RoutePlanned`, `RouteInvalidated` |
| **DispatcherAgent** (coordinator) | The plan | `assign_vehicles`, `create_order`, `objective_score` | Resolve conflicts and trade-offs; justify the plan; produce the situation report | `PlanCreated`, `PlanRevised`, `OrderPlaced`, `ApprovalRequested`, `DeliveryCompleted` |

**Collaboration pattern:** agents communicate **only through the event bus** (typed events), never by calling each other's internals. The Dispatcher subscribes to everything, owns the plan, and is the only agent that creates orders.

### 5.2 Planning objective
Minimise: `Σ (priority_weight × unmet_demand) + α × total_ETA + β × risk_exposure`.
Hard constraints: never route through a blocked edge; never exceed vehicle capacity; never reserve more stock than exists.

### 5.3 Re-planning rules (anti-thrash)
- **Triggers:** any active route intersects a new hazard; vehicle breakdown; supplier stock-out; new or changed demand.
- **Debounce:** coalesce triggers within a 1-second window.
- **Hysteresis:** only replace a valid plan if the new plan improves the objective by at least a configurable `REPLAN_MIN_GAIN` (default 5%). An **invalid** plan (violates a hard constraint) is always replaced.
- **Time-to-replan** is measured and shown on the scorecard.

### 5.4 Human approval gate
- Any order whose estimated value exceeds `APPROVAL_THRESHOLD_INR` (default ₹50,000) enters `PENDING_APPROVAL`.
- It dispatches only after `POST /orders/{id}/approve` from the UI. A `DEMO_AUTO_APPROVE_SECONDS` setting can auto-approve after N seconds for hands-free demos, and the decision log must say so.

### 5.5 Decision trace (explainability is a core feature)
Every agent action writes a `Decision` record: `id, ts, agent, action, inputs_summary, reasoning, alternatives_considered, outcome, used_llm (bool), fallback_used (bool)`. The UI Agent Feed renders these as readable sentences.

### 5.6 Simulation clock
Tick-based clock with speed multiplier (1x, 5x, 20x), play/pause, and reset. All time-dependent logic reads the sim clock, never the wall clock, so replay is deterministic.

### 5.7 Replay mode
`REPLAY=1` runs from `data/replay/<scenario>.jsonl` with **zero external calls** (cached weather, `ScriptedLLM`, seeded RNG). Recording mode writes a new replay from a live run. The final demo must work in both modes.

---

## 6. PHASE 0 — SPEC GENERATION (documents only, no application code)

Create the following files. Each must be **complete, specific and internally consistent**, not placeholder prose. Use tables and Mermaid diagrams where noted. Write them in this order, because later files depend on earlier ones.

| # | File | Required contents |
|---|---|---|
| 1 | `AGENTS.md` | Rules for any AI coding agent working in this repo: stack, folder map, commands (run, test, lint), coding standards, the rules from §0, "definition of done", and "never do" list. Keep under 150 lines. |
| 2 | `docs/00_ASSUMPTIONS.md` | Every assumption you made (bbox, thresholds, ADK vs custom runtime, seed values, unknown judging rubric, unknown time limit). Format: `ID, Assumption, Why, Impact if wrong, How to change`. Include an "Open questions for the human" list. |
| 3 | `docs/01_PRD.md` | Problem, users (relief coordinator, field supervisor), goals and non-goals, user stories with acceptance criteria, success metrics, MVP vs stretch, and a **requirements-to-challenge-statement traceability table** proving every phrase of the original challenge is covered. |
| 4 | `docs/02_ARCHITECTURE.md` | Component diagram (Mermaid), data-flow diagram, sequence diagram of the "flood this road" scenario end to end, runtime modes (live, replay), error-handling and fallback matrix, and folder structure. |
| 5 | `docs/03_AGENT_SPECS.md` | One section per agent: purpose, inputs (events consumed), outputs (events emitted), tools with signatures, LLM prompt template (system and user), expected JSON output schema, failure and fallback behaviour, 3 worked examples. |
| 6 | `docs/04_DATA_CONTRACTS.md` | Every Pydantic model and event type with fields, types, units and examples; SQLite schema; JSONL replay format; seed-file schemas. This file is the single source of truth. |
| 7 | `docs/05_API_SPEC.md` | REST and SSE endpoints with request and response examples. Must include at minimum: `GET /state`, `GET /stream` (SSE), `GET /decisions`, `GET /metrics`, `POST /scenarios/{name}/start`, `POST /events/flood-road`, `POST /events/supplier-stockout`, `POST /events/vehicle-breakdown`, `POST /events/new-demand`, `POST /orders/{id}/approve`, `POST /sim/{play,pause,speed,reset}`. |
| 8 | `docs/06_SCENARIOS.md` | Scripted scenarios with exact seed state, timed events, and **expected agent behaviour and expected metrics**: (S1) Baseline delivery with no disruption; (S2) **Flood the bridge** (the hero scenario); (S3) Supplier stock-out forces re-sourcing; (S4) Vehicle breakdown mid-route; (S5) Cascading failure (flood plus stock-out plus demand spike). |
| 9 | `docs/07_UI_SPEC.md` | Layout, every component, states (loading, empty, error, live, replay), interactions (click road to flood, approve order, scenario picker, speed control), keyboard shortcuts, the map legend, accessibility notes, and the **visual design system** (see §8). Include an ASCII wireframe. |
| 10 | `docs/08_TEST_PLAN.md` | Unit tests per tool, integration tests per agent, **scenario acceptance tests** (assertions that match `06_SCENARIOS.md`), property tests for routing (never crosses a blocked edge), anti-thrash tests, fallback tests (LLM down, weather down), and a coverage target. |
| 11 | `docs/09_METRICS.md` | Exact formulas for the scorecard: demand fulfilled %, priority-weighted fulfilment, average and max ETA, number of re-plans, time-to-replan, reroutes caused by hazards, orders placed vs approved, LLM calls vs fallbacks. Define "before" and "after" baselines precisely. |
| 12 | `docs/10_BUILD_PLAN.md` | Ordered task list for Phases 1 to 9 with checkboxes, dependencies, rough time estimates, and a per-task definition of done. |
| 13 | `docs/11_RISKS_AND_FALLBACKS.md` | Risk register (probability, impact, mitigation, fallback). Must cover: demo-day network failure, LLM latency or quota, routing slowness, re-plan thrash, scope creep, ADK issues, map tile failure. |
| 14 | `docs/12_DEMO_SCRIPT.md` | Minute-by-minute 3-minute script with exact clicks, exact words, what the screen shows at each moment, a 90-second short version, and a recovery plan if something breaks live. |
| 15 | `docs/13_SUBMISSION.md` | Skeleton for the course submission: project summary, how it satisfies each challenge requirement, architecture overview, tech stack, how to run, limitations, future work. Fill it fully at Phase 9. |

Also create now, as empty-but-correct skeletons: the full folder tree, `.env.example`, `.gitignore`, `README.md` (title and quickstart placeholder), and `pyproject.toml` / `package.json` stubs.

**Quality bar for Phase 0:** a different engineer who has never seen this prompt must be able to build the system from `docs/` alone.

---

## 7. PHASE 0.5 — CONSISTENCY AUDIT AND CHECKPOINT

1. Cross-check all documents against each other. Produce `docs/CONSISTENCY_REPORT.md` listing every contradiction found (event names, field names, endpoint paths, thresholds, scenario expectations) and **fix them at the source**.
2. Verify traceability: every requirement in `01_PRD.md` maps to at least one task in `10_BUILD_PLAN.md`, at least one test in `08_TEST_PLAN.md`, and (for user-visible features) a moment in `12_DEMO_SCRIPT.md`.
3. Verify every event type used in `03_AGENT_SPECS.md` is defined in `04_DATA_CONTRACTS.md`, and every endpoint used in `07_UI_SPEC.md` exists in `05_API_SPEC.md`.
4. Print to chat: the folder tree, the list of assumptions needing my review, the top 5 risks, and the proposed timeline.
5. **STOP. Wait for me to reply `GO`.**

---

## 8. VISUAL AND UX STANDARD (applies to Phase 6)

Every pixel must be intentional. The dashboard should feel like a premium mission-control tool, not a student project.

- **Theme:** dark, high-contrast, calm. A restrained palette: near-black surfaces, one accent (cool cyan or amber for attention), and a strict semantic scale for hazards (safe, caution, danger, blocked) that is also distinguishable without colour (patterns or icons) for accessibility.
- **Typography:** one clean variable sans for UI, one monospace for IDs, timestamps and metrics. Clear hierarchy, tabular numerals for live numbers.
- **Map:** dark basemap; hazard zones as soft translucent polygons with a gentle pulse only on **new** events; vehicles as small directional markers with smooth interpolated movement; routes as clean polylines, with the *previous* route fading out and the *new* route drawing in (this animation sells the re-plan moment).
- **Agent Feed:** each entry has an agent icon and name, a one-sentence decision, an expandable "why" (reasoning plus alternatives), and a badge for `LLM` or `FALLBACK`. New entries animate in; nothing jumps.
- **Scorecard:** big numbers with before and after deltas, updating live.
- **Approval card:** prominent, with the order summary, value, and Approve and Reject buttons.
- **Motion:** purposeful and quick (150 to 300 ms), respects `prefers-reduced-motion`.
- **States:** every panel has loading, empty and error states designed, not default.
- **Responsiveness:** primary target is a 1440×900 laptop screen, and it must remain usable at 1280×720 (projector).
- **Footer disclosure:** "Weather and roads are real data. Suppliers, vehicles and camps are simulated."

---

## 9. BUILD PHASES (after `GO`)

### Phase 1 — Scaffolding and data
- Repo structure, tooling, lint, type-check, CI-style `make check` (or `justfile`).
- Download and cache the road graph; cache weather fixtures; write seed files that match `04_DATA_CONTRACTS.md`.
- **Exit criteria:** graph loads in under 3 s; seed files validate against the Pydantic models; `make check` passes.

### Phase 2 — Domain core and deterministic tools
- Pydantic models, event definitions, SQLite layer, event bus (in-process, async, typed, with JSONL recording).
- Tools: hazard-to-edge intersection, safe pathfinding with blocked-edge exclusion and risk penalties, ETA, inventory reservation, capacity checks, assignment solver, objective function.
- **Exit criteria:** unit tests for all tools green; property test shows **no returned route ever crosses a blocked edge**; objective function matches `09_METRICS.md`.

### Phase 3 — Simulation engine
- Sim clock, vehicle movement along route polylines, demand and stock mutation, scenario loader, event injection, recorder and replayer.
- **Exit criteria:** running S1 headless to completion is deterministic (two runs with the same seed produce identical event logs).

### Phase 4 — Agents and orchestration
- `LLMClient` (Gemini) and `ScriptedLLM`; `AgentRuntime` (ADK if working, else custom); the five agents exactly as specified; decision-trace writer; anti-thrash logic; approval gate.
- Every LLM call must use structured JSON output, schema validation, one retry, then deterministic fallback.
- **Exit criteria:** scenario acceptance tests for S1 to S5 pass headless; in S2, a route that crosses the flooded edge is replaced within the configured time-to-replan; every decision has a trace record.

### Phase 5 — API layer
- All endpoints from `05_API_SPEC.md`, SSE stream with heartbeat and reconnect support, CORS for the dev frontend, OpenAPI docs.
- **Exit criteria:** API tests green; SSE emits the full event sequence for S2; an `httpx` script can drive a full scenario.

### Phase 6 — Frontend
- Build exactly what `07_UI_SPEC.md` describes, to the standard in §8.
- **Exit criteria:** all states implemented; "Flood this road" works by clicking a road on the map; re-route animation visible; approval flow works; runs in live and replay modes. Take screenshots into `docs/screenshots/`.

### Phase 7 — Scorecard and scenario polish
- Metrics endpoint and UI, before and after comparison, scenario picker, speed control, reset.
- Tune seed data so S2 produces a clearly visible, explainable improvement.
- **Exit criteria:** the scorecard numbers match a hand-computed expectation for S2 (documented in the phase report).

### Phase 8 — Hardening
- Failure injection tests (LLM down, weather down, SSE drop and reconnect); record final replay files for S1 to S5; performance check (smooth at 20x speed); remove dead code; secret scan; dependency pinning.
- **Exit criteria:** with the network disabled, `REPLAY=1` runs the full hero scenario flawlessly; fallback badges appear correctly in the feed.

### Phase 9 — Packaging and deliverables
- Final `README.md` (what it is, GIF or screenshots, quickstart in 5 commands, architecture diagram, scenario guide, limitations).
- Fill `docs/13_SUBMISSION.md` completely.
- Export the architecture diagram to PNG/SVG in `docs/assets/`.
- Final `docs/12_DEMO_SCRIPT.md` aligned with what the UI actually does.
- A `make demo` command that starts everything in replay mode and opens the dashboard.
- **Exit criteria:** a fresh clone plus the README quickstart works on a clean machine; every item in the Definition of Done below is checked.

---

## 10. REPOSITORY LAYOUT (create in Phase 0)

```
reliefswarm/
├── AGENTS.md
├── MASTER_PROMPT.md
├── README.md
├── Makefile                 # setup, dev, test, check, demo, record
├── .env.example
├── docs/
│   ├── 00_ASSUMPTIONS.md … 13_SUBMISSION.md
│   ├── CONSISTENCY_REPORT.md
│   ├── reports/             # phase_1.md … phase_9.md
│   ├── screenshots/
│   └── assets/
├── data/
│   ├── graph/               # area.graphml
│   ├── weather/             # cached Open-Meteo responses
│   ├── seed/                # suppliers.json, camps.json, vehicles.json
│   └── replay/              # s1.jsonl … s5.jsonl
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── models/          # pydantic models + events
│   │   ├── bus/             # event bus + recorder
│   │   ├── sim/             # clock, vehicles, scenarios, replay
│   │   ├── tools/           # deterministic tools (routing, hazards, inventory, assignment)
│   │   ├── agents/          # hazard, fleet, supplier, route, dispatcher
│   │   ├── llm/             # client, scripted fallback, prompts
│   │   ├── runtime/         # AgentRuntime (adk + custom)
│   │   ├── api/             # routers, sse
│   │   └── db/
│   └── tests/               # unit, integration, scenarios
└── frontend/
    └── src/
        ├── components/      # Map, AgentFeed, Scorecard, ApprovalCard, Controls
        ├── hooks/           # useEventStream, useSim
        ├── lib/
        └── styles/
```

---

## 11. DEFINITION OF DONE (final gate)

- [ ] All Phase 0 docs exist, are consistent, and match the shipped behaviour.
- [ ] `make check` (lint, types, tests) passes with real output pasted in `docs/reports/phase_9.md`.
- [ ] Hero scenario S2 runs end to end: flood a road, agents detect, re-plan, vehicles re-route, decisions explained, scorecard improves.
- [ ] No route in any test or demo ever crosses a blocked edge.
- [ ] Human approval gate works and is logged.
- [ ] Every decision in the feed has a reason, and LLM vs fallback is labelled.
- [ ] `REPLAY=1` works with the network off.
- [ ] Re-planning does not thrash (verified by test).
- [ ] UI meets §8 and is usable at 1280×720.
- [ ] README quickstart verified from a clean clone.
- [ ] Demo script rehearsed against the real UI, with a recovery plan.
- [ ] No secrets committed; simulated data clearly disclosed.

---

## 12. NEVER DO

- Never start coding before the `GO` checkpoint.
- Never let an LLM do arithmetic, routing, or inventory bookkeeping.
- Never let agents call each other directly; use the event bus.
- Never present simulated data as real.
- Never hide a failure; log it, fall back, and label it.
- Never claim a test passed without running it.
- Never add features outside §2 until every MVP exit criterion is green.

---

## 13. FIRST ACTION

Begin **Phase 0** now. Start with `AGENTS.md` and `docs/00_ASSUMPTIONS.md`, then proceed through the table in §6 in order. When Phase 0 and Phase 0.5 are complete, print the checkpoint summary and **STOP** until I reply `GO`.