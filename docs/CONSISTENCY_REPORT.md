# Phase 0.5 consistency checkpoint

The Phase 0 specs cover the complete build from provider preflight through the course submission. The preserved [master prompt](planning/MASTER_PROMPT.md) is source material. The accepted [brief](planning/Surge%20AI%20Build%20Brief.md) records the later provider decisions. The current execution baseline is the set of documents indexed below.

## Findings and resolutions

| Conflict or omission found | Resolution | Owning specs |
| --- | --- | --- |
| The master prompt preferred Gemini with optional ADK. The user chose DeepSeek via Command Code and a live Gemini judging run. | One ADK workflow supports a primary DeepSeek profile and a direct Gemini profile. Phase 1 checks both authenticated paths, and judging requires authentic trace evidence. | [Architecture](02_ARCHITECTURE.md), [agents](03_AGENT_SPECS.md), [build plan](10_BUILD_PLAN.md) |
| The draft API listed only approval while the UI required rejection. | Add rejection with an atomic terminal transition and release of unneeded unpicked resources. Put both paths in the API and test plan. | [API](05_API_SPEC.md), [tests](08_TEST_PLAN.md) |
| An initial API example used fixture order aliases, an item field name, and an incomplete SSE payload. | Use UUID order IDs, the canonical `sku` field, versioned keyed-edge event payloads, and the same command receipt for controls and queued event injection. | [Data contracts](04_DATA_CONTRACTS.md), [API](05_API_SPEC.md) |
| Pending order creation, approval, placement and first movement had ambiguous audit events. | A pending order emits `ApprovalRequested`. Acceptance emits `OrderApproved` followed by `OrderPlaced`. Actual pickup emits `OrderDispatched`. Placement and approval counters have distinct definitions. | [Agents](03_AGENT_SPECS.md), [data contracts](04_DATA_CONTRACTS.md), [metrics](09_METRICS.md) |
| The prompt treated replay as both a recorded event log and an interactive fallback. | Use separate interactive offline simulation and immutable playback profiles. Playback controls do not create scenario facts. | [Architecture](02_ARCHITECTURE.md), [API](05_API_SPEC.md), [UI](07_UI_SPEC.md) |
| Public online map tiles would have undermined the network-off requirement. | Bundle a bounded, attributed map layer derived from the graph. Rehearse the full offline dashboard without external tile or asset requests. | [Architecture](02_ARCHITECTURE.md), [risks](11_RISKS_AND_FALLBACKS.md), [OSMF tile policy](https://operations.osmfoundation.org/policies/tiles/) |
| Forecast, simulated hazard, and closure were easy to conflate. | Preserve source, timestamp and simulation labels. Forecast informs caution and risk. An explicit scenario or operator command closes a keyed edge. | [Assumptions](00_ASSUMPTIONS.md), [agents](03_AGENT_SPECS.md), [UI](07_UI_SPEC.md) |
| Graph and route examples were at risk of using a node pair for two parallel edges. | Carry directed integer edge keys through selection, validation, ETA, movement, SSE, and rendering. Test blocked and open parallel keys. | [Data contracts](04_DATA_CONTRACTS.md), [scenarios](06_SCENARIOS.md), [tests](08_TEST_PLAN.md) |
| The debounce and 5% rule could delay invalidation. A route request with no path could be mistaken for invalidation of an existing route. | Hard invalidation stops movement immediately and bypasses the soft threshold. Return a no-path route response, hold custody, and keep the ETA unavailable. | [Agents](03_AGENT_SPECS.md), [scenarios](06_SCENARIOS.md), [metrics](09_METRICS.md) |
| Before/after figures could compare different conditions or confuse projected and delivered stock. | Freeze the same post-flood state for both candidate assessments. Mark the old route infeasible and track projections separately from physical delivery. | [Metrics](09_METRICS.md), [UI](07_UI_SPEC.md), [demo](12_DEMO_SCRIPT.md) |
| Hand-computed synthetic ETAs could be presented as Hyderabad road results. | Phase 1 binds the live scenario to verified graph edges and recomputes its figures. Exact acceptance values apply to the synthetic graph. | [Scenarios](06_SCENARIOS.md), [metrics](09_METRICS.md), [build plan](10_BUILD_PLAN.md) |
| A model response could arrive after the accepted plan changed. | Log concise evidence-based rationale against its original decision and revision; never use an old response to change a current plan. | [Architecture](02_ARCHITECTURE.md), [agents](03_AGENT_SPECS.md), [tests](08_TEST_PLAN.md) |

## Requirement trace

| Requirement | Build work | Planned check | Demo moment |
| --- | --- | --- | --- |
| R1 weather and provenance | P1.2, P3.1 | T01, T10 | Weather chip and simulated closure label |
| R2 fleet position | P3.1, P6.1 | T02, T11, T19 | Truck approach, reroute and S4 breakdown |
| R3 supply availability | P2.3, P5.1 | T03, T12, T18 | Inventory highlight and S3 re-source |
| R4 keyed route safety | P2.2 | T04, T05, T13 | Close selected bridge and show open alternate |
| R5 coordinated orders | P2.1, P4.1 | T06, T14 | Agent decision feed and delivery |
| R6 replan behavior | P4.2 | T07, T17, T20 | Hazard-to-reroute and scorecard |
| R7 order approval | P2.3, P4.2, P7.2 | T08, T21 | ₹60,000 pending order and manual approval |
| R8 dual live model proof | P1.1, P4.1 | T09, T15 | DeepSeek and Gemini explanation badges |
| R9 dashboard and API | P5.1, P6.1, P6.2 | T22, T23, T24 | Run selector, map, feed, scorecard and approval |
| R10 network-off recovery | P3.2, P8.2 | T25, T26 | Offline recovery rehearsal |
| R11 submission and release | P9.1, P9.2 | T27 | Package and quickstart shown in submission |

## Checkpoint

Review [assumptions A01, A05–A09](00_ASSUMPTIONS.md) for region, scenario timing, approval, priorities, scope, and judging time. The five largest review risks are access to both live providers, venue connectivity, valid bridge alternatives on the pinned graph, conflicting stock/approval retries, and visible offline recovery. The [build plan](10_BUILD_PLAN.md) estimates 9–13 working days of engineering effort after `GO` and usable provider access. The estimate is provisional until the first provider and graph checks.

Phase 0 checks cover documentation and the skeleton. Execution tests start in Phase 1. Review the [verification output](reports/phase_0.md) for observed evidence.
