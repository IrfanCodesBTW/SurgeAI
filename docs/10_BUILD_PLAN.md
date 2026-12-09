# Build plan

> **Historical planning record.** This file is the Phase 0 plan, not a description of the shipped system. The implemented design is documented in [architecture](02_ARCHITECTURE.md) and [role narration specifications](03_AGENT_SPECS.md): a deterministic engine owns state, and five role narrators explain validated decisions. Items below that mention a typed bus or per-role tools were design intentions and were not implemented.

## Evidence and sequencing

The [build brief](planning/Surge%20AI%20Build%20Brief.md) accepts two live providers and a separate offline rehearsal. The [API research](planning/Surge%20AI%20Research%20and%20API%20Requirements.md#apis-and-credentials) documents provider URLs and the SDK adapter, while successful authenticated calls and the exact model IDs still need verification on the target environment. Test those first after the existing `GO` checkpoint so provider issues surface before the orchestration and UI depend on them. Start with deterministic graph and inventory tools because both live modes and offline simulation need the same reliable state changes.

The tasks below use requirement IDs from [the PRD](01_PRD.md). The [test plan](08_TEST_PLAN.md) supplies measurable assertions, and [the demo script](12_DEMO_SCRIPT.md) proves the user-visible behavior. Each phase has one integration owner and a written exit. Day estimates refer to focused work and exclude organizer response time or account setup outside the team.

## Work allocation

Codex GPT-6.2 Sol with Medium reasoning owns event and data contracts, order lifecycle, routing and stock invariants, integration, release checks, and approval of patches. Authorized Codex subagents can use the same model and reasoning profile for independent modules with clear ownership.

OpenCode with Command Code's `deepseek/deepseek-v4.1-flash` handles bounded fixtures, leaf UI components, tests with fixed interfaces, and independent reviews of linked docs. First verify access to the exact model and applicable workspace permissions without exposing credentials. Give each worker the checkout, base revision, owned paths, contract links, acceptance command, expected output and stop condition. Review changes and rerun the acceptance tests in the integration checkout before merging. No worker independently changes shared event names, payloads, safety gates, or phase scope.

## Phase 1 — Provider preflight, scaffolding, and data

**Estimate** 1–1.5 working days. **Depends on** accepted Phase 0.5 checkpoint and `GO`.

- [ ] **P1.1 | R8, R10** Verify Groq primary, Command Code DeepSeek secondary, and direct Gemini judging paths using the same scenario input and result schema. Record the effective model IDs, pinned SDK/adapter versions, elapsed time, schema validation result, and observed failure behavior without secrets. If a path fails, diagnose access, endpoint, quota, model, or schema behavior and retest materially changed configuration. Keep each unverified path open as a release dependency.
- [ ] **P1.2 | R1, R2, R3, R4, R10** Fetch the bounded OSM graph and weather fixture, record attribution and provenance, and generate the local road geometry layer. Validate canonical seeds for four item classes, suppliers, camps and vehicles. Pin the scenario fixture hashes. Bind the judged S2 to a bridge and alternate route on the cached graph, and record graph keys and measured route costs separately from the synthetic test fixture. Acceptance is three cold graph loads each under 3 seconds on the demo machine, valid Pydantic seeds, and no external map dependency offline.
- [ ] **P1.3 | R11** Establish the versioned toolchain, environment parsing, setup and check commands, lint and type checks. Verify the environment template contains empty credential values or documented inert placeholders. `make check` passes with actual output in the phase report.

## Phase 2 — Domain core and deterministic tools

**Estimate** 1.5–2 working days. **Depends on** P1.2, P1.3.

- [ ] **P2.1 | R1, R2, R3, R5, R7** Implement the models, SQLite migrations, event envelopes, durable outbox and typed subscriptions. Validate event schemas and a transactional failure that rolls back order, reservation, and emitted state together. Prove duplicate commands and event consumption produce one committed result.
- [ ] **P2.2 | R4, R6** Implement keyed-edge closure, candidate weighting and selection, stable tie ordering, ETA and revision validation. Verify one-way, open and blocked parallel edge, disconnected destination, and property cases. Every committed route is legal at its last validation.
- [ ] **P2.3 | R3, R5, R7** Implement quote ranking, reservations, capacity checks, deterministic assignment and approval comparison in paise, plus objective scoring. Verify over-capacity, insufficient inventory, concurrent reservation, and equality at the threshold. Recompute the worked scorecard example in [metrics](09_METRICS.md).

## Phase 3 — Simulation and record or replay

**Estimate** 1–1.5 working days. **Depends on** P2.1–P2.3.

- [ ] **P3.1 | R1, R2, R6** Implement the simulation clock, scenario loader, scoped inputs, movement and arrivals. Confirm 1x, 5x, and 20x change presentation pace only, and that pause or closure prevents unsafe movement at edge entry.
- [ ] **P3.2 | R2, R5, R10** Add deterministic event reduction, canonical fixture loading, JSONL recording and immutable playback. Exercise the same normalized headless S1 run twice and compare the logs under the deterministic identity contract. Verify playback and offline simulation have different write and network boundaries.

## Phase 4 — Agents and real provider wiring

**Estimate** 1.5–2 working days. **Depends on** P1.1, P3.1, P3.2.

- [ ] **P4.1 | R1–R8** Implement the five role contracts against the typed bus, using the same tools across runtimes. Integrate validation, one bounded retry, deterministic fallback, trace, and guarded action commit. Acceptance is a visible real model trace and validated decision through each live adapter, plus safe repeated fallback tests.
- [ ] **P4.2 | R5, R6, R7, R8** Implement immediate hold on invalid routes, same-tick deterministic replan, soft debounce and improvement threshold, approval routing, and decision audit. Headless S1–S5 pass. S2 preserves cargo, excludes the precise keyed closure and reports separate simulated and wall-clock replan timing. Check the actual state and event sequence: gated order approval request, committed approval, OrderPlaced after approval, and OrderDispatched only after the pickup commits cargo. Duplicate or conflicting approval commands never dispatch twice.
- [ ] **P4.3 | R2–R8, R10** Normalize outputs across live and offline contexts without flattening their provenance. Verify scenario acceptance through the deterministic stack, then rehearse the five agents with each live provider through the same tool boundary.

## Phase 5 — API and event delivery

**Estimate** 0.75–1 working day. **Depends on** P4.1, P4.2.

- [ ] **P5.1 | R1, R2, R3, R5, R7, R9** Implement scenario selection, simulation controls, event injection, snapshots, metrics, decision history, and both approval decisions in FastAPI. Check HTTP examples in [API spec](05_API_SPEC.md) against OpenAPI and successful, conflicting, and rejected commands.
- [ ] **P5.2 | R8, R9, R10** Implement SSE with heartbeat, persisted cursor, reconnect, deduplication, and snapshot recovery. Drive S2 end to end through an HTTP client, verify the documented event order, and reconnect across a stream interruption and run reset without duplicated or missed state.

## Phase 6 — Frontend

**Estimate** 1–1.5 working days. **Depends on** P5.1, P5.2. The map and leaf components may proceed in isolated checkouts against approved fixtures while the API is integrated.

- [ ] **P6.1 | R1, R2, R4, R6, R9, R10** Build the attributed map, keyed-road picker, hazards, vehicles, route replacement, and simulation controls. Confirm a keyboard-operable Flood action, reduced-motion behavior, and local map assets at 1280×720 with network disabled.
- [ ] **P6.2 | R3, R5, R7, R8, R9** Build orders and manual approval controls, agent feed with provider and fallback badges, status messages, and error recovery. Complete empty, loading, request-pending, and confirmed states with fixtures and API integration. Capture screenshot evidence after live and offline checks.

## Phase 7 — Scorecard and scenario polish

**Estimate** 0.5–1 working day. **Depends on** P6.1, P6.2.

- [ ] **P7.1 | R2, R3, R4, R6, R8, R9** Wire the exact metrics and matched snapshot baseline to the UI. Compare S2 values against the hand-computed record, distinguish an infeasible old plan from its historical ETA, and verify labels disclose model source.
- [ ] **P7.2 | R7, R9, R10** Rehearse S2 plus the approval extension, scenario picker, and speed controls. Approve and reject separate fixtures, then confirm replay can reproduce committed choices and that replay leaves controls read-only where specified.

## Phase 8 — Hardening

**Estimate** 1–1.5 working days. **Depends on** P7.1, P7.2.

- [ ] **P8.1 | R1, R4, R6, R7, R8, R9** Inject provider quota, latency and invalid JSON, weather failure, slow local routing, SSE loss, and stale approvals. Verify reasons and fallback labels, continued transaction and route safety, and acceptable frame pacing at 20x.
- [ ] **P8.2 | R10, R11** Record and validate S1–S5 with fixture and graph hashes. Disable networking and verify both interactive offline simulation and `REPLAY=1` playback with local assets. Run dependency and secret checks, and capture evidence of both live model rehearsals separately.

## Phase 9 — Submission and release

**Estimate** 0.5–1 day. **Depends on** P8.1, P8.2.

- [ ] **P9.1 | R11** Finish the README, exported architecture diagram, screenshots, scope disclosures, and [submission](13_SUBMISSION.md). Resolve all docs-to-runtime differences, duplicate manifest references, and release notes before the final check.
- [ ] **P9.2 | R7–R11** Verify the README from a clean clone, run `make check` and `make demo`, and rehearse the 3-minute and 90-second demonstrations in both live model modes and offline playback. Record actual command outputs, runtime and test evidence, final caveats, and the release commit.

## Phase completion

Run the scoped tests and `make check` before announcing a phase exit. Store real outputs and open constraints in `docs/reports/phase_N.md`, then create the phase commit requested by the master prompt. The sequence is roughly **9–13 working days** after `GO` with prompt access to both provider accounts. Recalculate the timeline after P1.1 and graph preparation. Prioritize the S2 closed-edge path, approval control, both live demos, and offline rehearsal before stretch features.
