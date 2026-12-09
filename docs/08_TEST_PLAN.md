# Verification plan

## Evidence and approach

Can a test catch a system that draws a convincing reroute but still travels into a blocked edge, books the same stock twice, or displays a scripted result as a live call? The [research and API note](planning/Surge%20AI%20Research%20and%20API%20Requirements.md) identifies parallel edges, offline map licensing, provider calls, and post-hazard comparisons as error-prone. Test the same keyed edge sequence across routing, ETA, movement, replay and render data. Scenario arithmetic and trace assertions come from [scenario fixtures](06_SCENARIOS.md) and the [metric contracts](09_METRICS.md).

The required implementation test runner is pytest with async and HTTP fixtures. Use frontend Vitest for pure reducers, with a browser smoke test for demo and projector behavior. Keep provider credentials out of routine test jobs. Live API acceptance runs only when intentionally configured. For backend domain, tools, simulation and agents, target at least 85% statement coverage, with explicit branch checks on closure, reservations, approvals, and idempotency. Track frontend reducer and mode logic in CI with an 80% statement target. Coverage never substitutes for correctness assertions.

## Deterministic tools and state

| ID | Scope | Assertion |
| --- | --- | --- |
| T01 | R1 hazard and weather | Fixture with rain and source timestamp creates an advisory hazard only under bounds, with live/cache provenance. Targeted closure intersects only its directed key when explicitly injected. Check geometry near polygon boundary and bridge crossing, and cache age display. |
| T02 | R2 fleet and capacity | Advance offset by integer simulated ticks, land exactly at end, preserve a partial edge on pause, keep position on breakdown and hard hold, and stop movement during pending approval. Capacity rejects cargo beyond each per-item limit and wrong unit or negative quantity. |
| T03 | R3 inventory and SQLite | Reserve, release, pick up and consume atomically, leaving on-hand and reserved balances consistent. Repeated command ID must not reserve twice. Concurrent requests for the last 100 L produce at most 100 L reserved. A retry after a rollback works once. A stock reduction invalidates excess pending reservations without changing loaded cargo. |
| T04 | R4 router | Shortest feasible keyed path with nonnegative travel and risk costs. Validate first and last endpoints, one-way orientation, parallel-key tie and closure behavior, partially traversed edge, no path and risk penalty. ETA equals summed remaining costs in ms; a held route returns null ETA. |
| T05 | R4 router property | Generate small seeded directed multigraphs with self-loops, parallel edges, varying costs, and edge closures. For every returned route, all exact keyed edges exist, are connected and remain open. Compare cost to brute force simple keyed paths on small graphs, and assert no path iff filtering blocks all routes. Check closure mutation between plan and commit prevents stale dispatch. |
| T06 | R5 assignment | Compute objective by hand for two suppliers, two vehicles and two priorities. Check incomplete supply, mixed commodities and feasible hold. Tie among equal candidate vehicles picks stable ID, repeated run picks same assignment. Invalid route, over-capacity and over-reservation candidates never commit. |
| T07 | R6 anti-thrash | For old valid score 100, candidates 96 and 95 exercise the 5% boundary. Batched inputs within 1000 simulated ms yield one normal commit. Hard invalidation bypasses debounce and minimum gain before further edge movement. Multiple hard triggers at a single tick create one revision from the final batch state. |
| T08 | R7 order and approval | At 5000000 paise dispatch eligibility follows normal rules. At 5000001 it enters pending approval and cannot move or pick up. Approve and Reject are repeat-safe, terminal conflicts are surfaced, stock released on rejected or expired orders, and simulated tick restarts cannot approve by elapsed time. |
| T09 | R8 provider adapter | Stub valid structured response, network failure, invalid JSON, unknown typed references, timeout, one retry, and deterministic fallback. Count attempts separately from successful decisions. Trace records source, model and event, sanitizes key material and rejects invalid structured output before writes. |

## Event and agent integration

| ID | Scope | Assertion |
| --- | --- | --- |
| T10 | R1 / R5 Hazard | Fixture weather updates are consumed, duplicate snapshots do not produce duplicate closure events, scripted closure has simulated provenance, road clear only invalidates or refreshes affected plans as needed. |
| T11 | R2 / R5 Fleet | Fleet movement enters the bus at ordered simulated timestamps. Breakdown triggers the dispatcher with truck ID and position; co-located transfer releases the old assignment, and a distant vehicle cannot receive cargo by mutation. |
| T12 | R3 / R5 Supplier | Quote references current inventory version. Reservation and stockout are durable and ordered. A stale quote loses against newer inventory without negative stock or a duplicate release. |
| T13 | R4 / R5 Route | Invalidation carries exact served edge/route ID. A stopped truck receives a feasible alternate only when it exists. Dispatcher consumes result through bus without direct calls between agents. |
| T14 | R5 / R6 Dispatcher | Seed to ordered events to assignments and reservations to delivery. Commit state and its causal domain events atomically. A later model rationale attaches to that exact revision and cannot delay the dispatch guard or overwrite a newer plan. Crash and duplicate event cases keep revisions and counters stable. |
| T15 | R8 live providers | Run an intentionally configured live S2 with Groq primary, exercise Command Code DeepSeek as the secondary, and run direct Gemini through ADK, each after a clean reset. In each run actual call provenance and successful structured schema validation appear in a decision linked to that flood revision. A local scripted or fallback result does not pass a live gate. Record provider, model, timestamp and redacted latency evidence. |

## Scenario acceptance

Fixture runs use fake provider and fixed weather. Each uses new run state. Compare final snapshot, deterministic semantic events, counters, commitment of explanation and actual versus projected quantities.

| Test | Scenario / requirements | Expected assertions |
| --- | --- | --- |
| T16 | S1 · R1–R6 | O01 follows `(P,J,0)` → `(J,C,0)` and delivers 100 L at 20000. Delivery coverage 100%, no revisions/hazard reroutes, one order, no manual approvals. Run it twice from a fresh same seed and assert identical canonical logs after normalizing run IDs and transport sequences. |
| T17 | S2 · R1–R6, R8–R10 | At 10000 select key 0, observe ordered cause to plan commit on same sim tick with open key 1, deliver at 30000. Frozen expected ETA null→20000, projected coverage 0→100%, actual stays 0 until delivery, one revision and one hazard reroute. Assert duplicated/historical UI events do not move the truck twice. Close both keys as a variant and assert held with intact cargo. |
| T18 | S3 · R3, R5–R6 | At 5000 stock-out before pickup cancels O01 and releases its reservation, routes O02 from S02 with 100 L, stops old scheduled pickup, delivers 25000, one revision. Final S01 on-hand and reservations are zero. |
| T19 | S4 · R2, R4–R6 | Break V01 at J exactly 10000, select V03 over equally eligible V04, move entire cargo once, deliver from route key 0 at 20000. One revision, one order, zero hazard reroutes. |
| T20 | S5 · R1–R6, R8 | One same-tick batch updates all three inputs and commits one plan. C01 held, C02 gets 80 L at 20000, raw 40%, weighted 20%, 120 L unmet, zero hazard reroutes. Check inventories, fleet capacity and route invariants at every committed event. |
| T21 | S2 extension · R7 | ₹60,000 order remains pending and excluded from the placed counter until explicit Approve. Confirm `OrderApproved` precedes `OrderPlaced`. Same action repeated yields no extra approval event, and racing Reject reports a conflict. Show distinct Reject path releasing stock on a fresh pending order. Unapproved stock contributes no projected delivery. |

## API, display, resilience and release

| ID | Scope | Assertion |
| --- | --- | --- |
| T22 | R9 API | Contract tests for every row of [API](05_API_SPEC.md), numeric bounds and malformed payloads, resource absence, duplicate mutations, revision conflicts, pause/step conditions, and scenario switching. Compare OpenAPI routes and types to the documented contract. |
| T23 | R9 SSE | Snapshot/stream handoff never loses first events. Disconnect during S2, resume after last sequence, redraw latest route without duplicate decision; older than replay window reloads snapshot. Stale stream cannot update a newly selected run. Simulate heartbeat and clients disconnecting. |
| T24 | R9 UI | At 1440×900 and 1280×720, an operator can launch S2, select the bridge, see previous and new route, inspect model/provider and rationale, approve/reject, inspect scorecard, reset, and change speed. Verify keyboard focus, non-colour hazard legend, loading/empty/error states, and reduced motion. |
| T25 | R10 offline and weather | Stub provider outage and weather timeout, verify labelled fallback and decision trace while invariants stay enforced. With network denied, run interactive S2 using local data then immutable replay S1–S5, with no HTTP egress. Leave demo UI playable from a local graph even if fonts/tiles are unavailable remotely. Replay controls cannot mutate recorded events. |
| T26 | R9 / R10 performance | On demo laptop, cold graph parse under 3000 ms. Use a fixed S2 rehearsal to record simulated and wall latency separately. At 20×, capture responsiveness and stream queue bounds without replay divergence. Benchmark synthetic data and the real cached Hyderabad graph explicitly. |
| T27 | R11 release | From clean clone run the documented quickstart and `make check`, take screenshots under docs/screenshots, replay cold without a network, verify missing keys show a helpful message, expose no keys in repo or logs, and validate submission links and recorded demo steps. |

Run and retain actual command output in the owning phase report. Phase 0 checks only specifications and skeleton structure. The scenario and runtime expectations here become executable evidence after `GO`.
