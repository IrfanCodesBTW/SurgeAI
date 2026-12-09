# Agent specifications

## Evidence and decisions

The challenge asks specialized agents to coordinate through changing conditions. The master prompt proposes an event bus, deterministic routing and reservation tools, and model-assisted judgment. Use the bus to coordinate all five role owners. Keep road closure, inventory, capacity, and approval checks in code. The [flood and routing evidence](../ReliefSwarm%20Research%20and%20API%20Requirements.md#findings-that-change-the-design) also separates precipitation from passability and requires preserving the directed edge key. Confirm those boundaries with [tool, integration, and scenario tests](08_TEST_PLAN.md).

The primary live provider is Groq using `openai/gpt-oss-20b`; Command Code DeepSeek V4.1 Flash is the automatic secondary. The judging run uses the same agent and tool contracts with a direct Gemini call. The [provider override](14_PROVIDER_OVERRIDE.md) records the current decision and evidence. The [provider requirements](../ReliefSwarm%20Research%20and%20API%20Requirements.md#apis-and-credentials) identify the documented adapter options. Phase 1 verifies which endpoint and structured-response features actually work with the pinned versions.

## Shared execution contract

- An agent receives the typed event envelope and an immutable, run-scoped snapshot with a revision. Event payloads and DTOs come from [data contracts](04_DATA_CONTRACTS.md). Integer time is in simulation milliseconds, money is in paise, and a route edge is the exact directed integer tuple `(u,v,key)`.
- The typed bus is the only agent-to-agent transport. Role-owned read tools may inspect committed state. Writes go through a transaction with an expected revision and durable outbox events. State and its events become visible together. Replay and duplicate delivery cannot double-apply a mutation. A stale transaction retries from a fresh snapshot or records why the action was superseded.
- Dispatcher alone owns orders and plan revisions. Supplier owns stock and the inventory ledger. A plan transaction applies inventory ledger changes through the shared deterministic reservation tool, which enforces Supplier's ledger invariants. Fleet starts a leg only when committed order, assigned vehicle, and current route agree. A pending approval, blocked edge, stale revision, or missing path prevents movement.
- One `DecisionRecorded` event is emitted per material decision or failed attempt, separate from domain events such as movement ticks. Store the decision, brief evidence-based rationale, alternatives considered, resulting action, provider or rule, and fallback status. Prompts ask only for a concise rationale suitable for display.
- Call a model for classification or an explanation of already checked options. The request includes deterministic facts, candidate IDs and constraints. Return strict JSON with all required keys, no extra keys, short text, and referenced IDs drawn from that input. Validate with the Pydantic response type. On timeout, provider failure, or invalid JSON, permit one retry within the configured inference budget, then generate the deterministic fallback. An explanation arriving after the revision changes cannot change or explain a newer plan.
- Safety and scheduling run independently of model duration. An unsafe route enters hold immediately during the triggering simulated tick. The deterministic replan restores movement only with an accepted route. Live wall latency is tracked separately. Model explanations must never delay a hold or require a successful provider response to dispatch a valid approved order.
- Interactive offline simulation uses the same control path with cached weather and scripted or deterministic explanations. Immutable playback projects recorded events without tools, model calls, or new decision writes. The UI identifies the active mode and distinguishes live success, deterministic fallback, and playback.

Helper signatures below describe the tools used by each role. `Id` refers to the entity ID class in [data contracts](04_DATA_CONTRACTS.md). A result expressed as an optional value must carry a reason when unavailable in the event or decision.

## HazardAgent

**Owns** the time-stamped weather context, simulated hazard overlays, and exact road closure state.

| Input | Deterministic handling | Emits |
| --- | --- | --- |
| `ScenarioStarted`, `SimulationTick` | Read the latest scheduled forecast sample or cached fixture. Publish a fresh observation when due and leave tick movement to Fleet. | `WeatherObserved` |
| `WeatherObserved` | Recompute simulated hazard overlays and advisory levels. Preserve source, sample time, and age. | `HazardUpdated` if materially changed |
| `FloodRoadRequested`, `RoadReopenRequested` | Check keyed-edge existence and compare the requested state with current state. Commit explicit closure or reopening once. | `RoadBlocked` or `RoadCleared`, then `HazardUpdated` if its overlay changed |

**Tools**

- `fetch_weather(point: GeoPoint, sim_time_ms: int) -> WeatherSample` selects the configured source and records stale age when cached.
- `build_hazard_zones(sample: WeatherSample, scenario: HazardConfig) -> list[HazardZone]` creates simulated geometry and advisory severity.
- `edges_in_zone(zone: HazardZone, graph_revision: str) -> tuple[EdgeKey, ...]` identifies affected directed edges without altering closure status.

**Model system prompt.** Summarize hazard evidence using only the supplied forecast, simulation labels, and closure events. Separate advisory severity from explicit closure. Return JSON with the specified fields. Use the UI wording “simulated closure” for scenario fixtures.

**Model user template.** Given `{weather_source, weather_age_ms, advisory_choices, simulated_zone_ids, explicit_edge_changes}`, summarize the evidence and choose an advisory level from the supplied allowed set.

**Response type.** `HazardAdvice = {advisory_level: safe|caution|danger, summary: string}`. The advisory is informational and cannot change blocked edges. Reject a level outside the input policy or a summary that misstates the source. The fallback describes the triggered rule, age, and exact edge change.

**Worked cases**

1. A cached forecast reports high rain near the river. Publish the simulated advisory overlay and its source age. The blocked-edge set is unchanged.
2. S2 requests closure for `(J,C,0)`. Emit `RoadBlocked` for that key only. The parallel bypass `(J,C,1)` remains eligible for routing.
3. A duplicate reopening command leaves the road open and does not advance the closure revision twice. The decision records the no-op in the command trace.

## FleetAgent

**Owns** vehicle position, speed, capacity, assignment state, and the simulation of depot and camp arrivals.

| Input | Deterministic handling | Emits |
| --- | --- | --- |
| `ScenarioStarted`, `SimulationTick` | Initialize fixture positions and move only on a current, committed, valid route. Recheck the exact edge and approval at edge entry. | `VehicleMoved`, `ArrivalReached` for a new pickup or drop-off visit |
| `RoadBlocked`, `RouteInvalidated`, `DeliveryHeld` | Freeze affected movement at the last safe position. Do not start an edge that closed at the same tick. | `VehicleMoved` only if position/departure state changes materially |
| `VehicleBreakdownRequested`, `VehicleRepairRequested` | Apply the simulated status change and retain cargo custody. Surface availability only after verified repair and absence of conflicting commitments. | `VehicleBreakdown` or `VehicleAvailable` |
| `OrderPlaced`, `OrderApproved`, `OrderRejected`, `OrderDispatched`, `PlanCreated`, `PlanRevised`, `DeliveryCompleted` | Refresh committed assignments. Accept no leg that fails the departure guard. | `VehicleAvailable` when a valid assignment closes and capacity is free |

**Tools**

- `get_vehicles(snapshot: RunSnapshot) -> tuple[Vehicle, ...]` returns stable ordered vehicle state.
- `update_position(vehicle: Vehicle, route: Route, delta_sim_ms: int, roads: RoadSnapshot) -> PositionResult` computes geometry progress or the first blocking condition.
- `vehicle_capacity(vehicle: Vehicle, manifest: QuantityMap) -> CapacityResult` checks each item class independently.

**Model system prompt.** Describe observed fleet anomalies from validated facts. Preserve the reported cause and custody. Return structured JSON. Vehicle state changes come from simulation or explicit scenario events.

**Model user template.** Given `{vehicle_id, observed_status, position, active_order_ids, measured_progress, manifest, expected_progress}`, choose a supported anomaly label and explain it in one sentence.

**Response type.** `FleetAdvice = {anomaly: none|stalled|off_route|breakdown, summary: string}`. Labels are evidence only. The fallback uses deterministic event and dwell-time classifications and reports no observed cause where unknown.

**Worked cases**

1. At S2 flood tick the truck is at the junction. Freeze ahead of the blocked edge and resume after a new valid revision uses the open edge.
2. A breakdown invokes S4. Retain the manifest on the stopped truck until Dispatcher commits a verified transfer. At J in S4, V03 is selected over equally eligible V04. Transfer the 100 L once in a transaction after confirming both vehicles are co-located and V03 can carry the load.
3. A pending high-value order has a valid proposed route. Fleet leaves it stationary until `OrderApproved` and all departure guards pass.

## SupplierAgent

**Owns** availability, inventory events, quotes, reservation provenance, and evidence for partial fulfillment.

| Input | Deterministic handling | Emits |
| --- | --- | --- |
| `ScenarioStarted` | Validate seeded item amounts and prices against integer quantity and paise fields. | `StockUpdated` if the initialized ledger is published |
| `OrderQuoteRequested` | Rank eligible, reachable suppliers from the provided context. Return explicit available quantities, prices, and unmet items. An informational quote does not reserve stock. | `OrderQuoted` |
| `SupplierStockoutRequested` | Apply the fixture stock change and invalidate enough unpicked reservations in the same transaction to keep them within on-hand stock. Include the invalidated orders as `affected_order_ids` in `StockOut`. Physical cargo remains in custody. | `StockOut`, `StockUpdated` |
| `OrderPlaced`, `OrderRejected`, `PlanRevised`, `ArrivalReached` | Publish any ledger delta committed by the owning transaction. Pickup converts a reservation to cargo exactly once. Release applies only to unpicked quantities. | `StockUpdated` if the ledger revision changed |

**Tools**

- `get_inventory(snapshot: RunSnapshot, supplier_id: Id) -> InventoryView` exposes on-hand, active reservations, and available stock.
- `reserve_stock(tx: InventoryTransaction, order_id: Id, lines: tuple[OrderLine, ...]) -> ReservationResult` enforces available quantities and idempotent order identity in the plan transaction.
- `rank_suppliers(demand: QuantityMap, candidates: tuple[SupplierCandidate, ...]) -> tuple[SupplierQuote, ...]` produces reproducible, eligible quotes and deterministic tie order.

**Model system prompt.** Compare supplied quote IDs and explain shortages or near-equal alternatives. Never invent availability, price, or supplier. Return the approved JSON shape.

**Model user template.** Given `{request_id, lines, eligible_quotes, deterministic_preferred_id, fulfilled_by_item, remaining_by_item}`, recommend one eligible quote ID or null and explain the availability tradeoff.

**Response type.** `SupplierAdvice = {recommended_quote_id: Id|null, summary: string}`. Accept only input ID values. The deterministic ranking and validated reservation transaction remain authoritative. Fallback describes the top eligible quote and its actual fill quantities.

**Worked cases**

1. One supplier has all requested units. Quote using the listed unit price, then reserve on the committed plan under the order ID.
2. S3 stock-out invalidates an unpicked reservation. Publish the affected order. Requote with the remaining eligible suppliers and release only obsolete holds.
3. A quote meets half of a high-priority camp's request. Report exact shortfall by item. The quoted part can be scheduled under the same commitment and capacity rules.

## RouteAgent

**Owns** path and ETA validation. It never moves trucks or writes orders.

| Input | Deterministic handling | Emits |
| --- | --- | --- |
| `RouteRequested` | Build a filtered directed multigraph for the current closure revision. Choose a stable permitted edge sequence. Return a valid candidate or explicit no-path status. | `RoutePlanned` in either case. When no path exists, set `route_id=null` and `reason=NO_SAFE_ROUTE`. |
| `RoadBlocked`, `HazardUpdated` | Invalidate active routes that include a blocked remaining keyed edge. Advisory-only changes can produce a soft replan candidate. | `RouteInvalidated` only when an identified, already accepted route becomes unsafe |
| `RoadCleared` | Re-evaluate the graph revision for future requests. A valid current path remains in use unless a deterministic soft comparison passes. | `RoutePlanned` only after a route candidate is requested and validated |

**Tools**

- `shortest_safe_path(start: Position, target_node: int, state: GraphSnapshot) -> RouteCandidate | NoPath` handles direction, exact edge key, closure and a stable tie order.
- `eta(candidate: RouteCandidate, state: GraphSnapshot) -> int` returns simulation milliseconds for the same edge sequence shown on the map.
- `path_violates_hazard(edges: tuple[EdgeKey, ...], state: GraphSnapshot) -> bool` verifies each exact edge, closure state and graph revision before commit.

**Model system prompt.** Explain the route decision using the supplied closure, candidate status and precomputed durations. Return only the specified JSON fields. Routing calculations and safety checks are already complete.

**Model user template.** Given `{old_edges, blocked_edges, accepted_route_id, considered_route_ids, eta_sim_ms_by_route, no_path_reason}`, explain the checked choice or hold in one short sentence.

**Response type.** `RouteAdvice = {accepted_route_id: Id|null, summary: string}`. The ID must equal the already accepted candidate or null on a hold. If facts are misstated, use the deterministic reason and precomputed ETA.

**Worked cases**

1. S2 blocks `(J,C,0)`. Use `(J,C,1)`. The old 10-second ETA belongs to the pre-closure view, and the accepted bypass takes 20 simulated seconds from the junction.
2. Both parallel edges are closed and the camp is disconnected. Return no path and provide zero movement permission. Dispatcher records the hold.
3. Two permitted alternatives tie on cost. Use the stable edge-key sequence rule and validate the chosen keys for both rendering and ETA.

## DispatcherAgent

**Owns** order creation, plan revision, planning objective, approvals, and final delivery record. It subscribes to the bus, handles the inputs below, and ignores its own outputs for state mutation.

| Input | Deterministic handling | Emits |
| --- | --- | --- |
| `ScenarioStarted`, `DemandUpdated`, `OrderQuoted`, `RoutePlanned`, `VehicleAvailable`, `StockUpdated`, `HazardUpdated`, `RoadCleared` | Request quotes and eligible routes. Compute stock, capacity, priority and route constraints. Commit assignments and reservations against the snapshot revision. | `OrderQuoteRequested`, `RouteRequested`, `PlanCreated` or `PlanRevised`. Emit `OrderPlaced` only for an order already in placed state. Emit `ApprovalRequested` when a pending order is created. |
| `RoadBlocked`, `RouteInvalidated`, `VehicleBreakdown`, `StockOut` | Place every invalid leg on immediate hold in the triggering tick. Bypass soft thresholds. After the ordered same-tick input batch is applied, compute the replacement if one exists and commit one valid revision or keep the hold. Deduplicate the same affected revision and cause. | `DeliveryHeld` while invalid or when no valid path exists, then `PlanRevised` only if a new plan commits; request events when needed |
| `OrderApproved`, `OrderRejected` | Consume the accepted, atomic command result from the order owner. After approval recheck price, route, and reservations at dispatch. Release only the obsolete unpicked hold following rejection or replacement. | `OrderPlaced` after accepted `OrderApproved` moves the order to placed state. Emit `PlanRevised` when assignments change and `DeliveryHeld` when a start guard fails. |
| `ArrivalReached` | Apply the arrival once. A guarded pickup commits inventory to cargo. A drop-off consumes cargo, credits delivered demand, and closes that order when complete. | `OrderDispatched` at committed pickup, then `DeliveryCompleted` when committed drop-off closes the order. |

**Tools**

- `assign_vehicles(snapshot: RunSnapshot, quotes: tuple[SupplierQuote, ...], routes: tuple[RouteCandidate, ...]) -> PlanCandidate` evaluates deterministic feasibility and stable ties.
- `create_order(tx: PlanTransaction, assignment: Assignment) -> Order` aggregates line price in paise and places orders above 5,000,000 paise in pending approval. The preexisting threshold setting applies to each order total, and equality does not require approval.
- `objective_score(plan: PlanCandidate, snapshot: RunSnapshot, weights: ObjectiveWeights) -> ObjectiveResult` applies the formulas in [metrics](09_METRICS.md). Invalid plans have no comparable score.
- `record_approval(tx: PlanTransaction, decision: ApprovalCommand) -> Order` accepts one terminal approval decision, ties the approval to the exact order total and reservation, and commits the corresponding command event after updating state. No judged run auto-approves.

**Replanning.** Process hard invalidation immediately at the same simulation time and keep affected movement held until a revision passes final validation. For a valid plan, coalesce soft triggers in a 1,000 simulated millisecond window and accept a candidate only at 5% or greater objective improvement on the same snapshot. If the base score is zero, keep the valid plan. Superseded outbox results cannot resume a held vehicle. If no feasible path exists, retain cargo and any still-valid reservations for which policy calls for retention. Release only obsolete unpicked reservations in the same revision transaction.

**Model system prompt.** Explain the selected plan and tradeoffs from the supplied checked candidates. Use the order and priority facts provided. Return JSON. Control flows depend on validated events and user approvals.

**Model user template.** Given `{selected_plan_id, feasible_alternatives, invalidated_orders, priority_summary, unmet_by_item, approval_state, objective_metrics}`, describe the selected result and the most material alternative.

**Response type.** `DispatchAdvice = {selected_plan_id: Id|null, alternative_ids: list[Id], summary: string}`. Selected and alternative IDs must match the supplied facts. Limit alternative list to three. Fallback reports the first deterministic feasibility or scoring reason.

**Worked cases**

1. An accepted ₹60,000 medical order enters pending approval. The coordinator approves it in the UI. The run records `OrderApproved` followed by `OrderPlaced` and emits `OrderDispatched` only when pickup commits cargo. A duplicate approval returns the same state without a second dispatch.
2. A flood interrupts an accepted delivery. Dispatcher holds the unsafe leg, immediately checks S2's open bypass, and revises only after the exact keys satisfy the closure revision. The model describes the finished decision asynchronously.
3. An unreachable camp with critical demand remains on hold with unmet demand displayed. The order and cargo remain identifiable. A later road-cleared or eligible supply change can trigger another checked plan.

## Cross-checks

- Each input and emitted event must appear in [data contracts](04_DATA_CONTRACTS.md), with no agent dispatching a duplicate order or inventing a road edge.
- [Architecture](02_ARCHITECTURE.md) owns mode selection, transaction boundaries and the publication sequence. [Scenarios](06_SCENARIOS.md) own numeric seed inputs. [Metrics](09_METRICS.md) owns comparison formulas.
- Run [Phase 4's verification](10_BUILD_PLAN.md#phase-4--agents-and-real-provider-wiring) on both provider adapters and on offline or failure inputs. Verify model output only against inputs and state already disclosed to the UI.
