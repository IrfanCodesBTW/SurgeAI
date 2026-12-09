# Data contracts

Version 1 contracts are the shared source for Pydantic, SQLite, seed JSON, the event stream, and scenario recordings. UUIDs are lowercase text on the wire. Unknown fields in commands and seed envelopes are validation errors. Event readers must check the declared schema version. Wire names use snake_case apart from PascalCase event types.

## Values and identifiers

| Type | Format and constraints |
| --- | --- |
| `NodeId`, `EdgeRef` | Signed integer OSM node ID and ordered tuple `[u,v,key]` of integers. The parallel-edge key is nonnegative. Example `[101,104,1]`. |
| `EntityId` | Non-empty stable slug such as `V01`, `C01`, or `S01`. Scope by run. |
| `RecordId` | UUID for run, event, order, plan, route, decision, weather sample and request records. Human fixture aliases such as O01 resolve to deterministic UUIDs in tests. |
| Position | WGS84 longitude and latitude `[lon,lat]`. Vehicle movement tracks a keyed edge and integer offset in millimetres, or an unambiguous graph node. |
| Time and units | `sim_time_ms` and durations are nonnegative integer milliseconds. Deterministic tick 1000 ms. `observed_at` is UTC RFC 3339. Money is integer paise. Distance is metres unless explicitly suffixed `_mm`. |
| SKU and items | `drinking_water` in whole litres. `food_kits`, `medical_kits`, `blankets` in whole units. An `Items` map has only those keys and nonnegative integer values. Missing key means zero. Commands must contain at least one positive quantity where they request goods. |
| Priority | 1 critical, 2 high, 3 normal. Weights 3, 2, 1 respectively. |
| Run mode | `live_groq`, `live_deepseek`, `live_gemini`, `offline_sim`, `replay`. Simulation speed 1, 5, or 20. |
| Decision source | `llm`, `fallback`, `rule`. Replay is a run mode. Provider is `groq`, `command_code`, or `gemini` on successful LLM decisions. `provider` and `model_id` are null for rule and fallback decisions. Failed attempt counts are separate telemetry. |

## Domain models

An ID suffixed `_id` uses the identifier type of the referenced model. Fields are required unless marked nullable or optional. Run-scoped records contain `run_id`. Persist optimistic integer `revision` on mutable records.

| Model | Fields and invariants | Example |
| --- | --- | --- |
| Graph reference | `graph_id`, `graph_sha256`, `bbox` (west, south, east, north), `source`, `extracted_at`, `attribution`, `graph_revision` | `graph_id=hyderabad-musi-v1` |
| Road edge | `edge`, `length_m`, `travel_time_ms`, `geometry` (line of positions), `status` (`open`, `caution`, `blocked`), `risk_bps` (0–10000), `hazard_ids` | `[101,104,0]`, blocked |
| Weather sample | `sample_id`, `observed_at`, `valid_at`, `position`, `precipitation_mm`, `precipitation_probability_pct`, `wind_kph`, `source` (`live`, `cached`, `fixture`) | 0.8 mm, cached |
| Hazard | `hazard_id`, `severity` (`caution`, `danger`, `blocked`), `source` (`weather_inference`, `scenario`, `operator`), `geometry` (nullable polygon), `edges`, `sample_id` (nullable), `sim_time_ms`, `simulated` | Bridge exercise, scenario, simulated |
| Supplier | `supplier_id`, `name`, `node_id`, `stock`, `reserved`, `unit_price_paise` (per-SKU integer map), `revision`, `simulated=true` | 180 L on hand and 100 L reserved |
| Camp | `camp_id`, `name`, `node_id`, `population`, `priority`, `demand`, `delivered`, `revision`, `simulated=true` | 100 L demand, 0 L delivered |
| Vehicle | `vehicle_id`, `name`, `depot_node_id`, `node_id` (nullable while traversing), `edge` (nullable), `offset_mm`, `speed_kph`, `capacity`, `cargo`, `status` (`available`, `reserved`, `en_route`, `held`, `broken`), `route_id` and `order_id` (nullable), `revision`, `simulated=true` | At node 101 or 5000 mm along edge `[101,104,1]` |
| Reservation | `reservation_id`, `order_id`, `supplier_id`, `items`, `status` (`reserved`, `consumed`, `released`), `revision` | 100 L reserved for one order |
| Quote | `quote_id`, `request_id`, `supplier_id`, `camp_id`, `items`, `unit_price_paise`, `total_paise`, `supplier_revision` | 100 L × 1000 paise |
| Order | `order_id`, `camp_id`, `supplier_id`, `vehicle_id` (nullable), `reservation_id`, `items`, `total_paise`, `status` (`pending_approval`, `placed`, `dispatched`, `delivered`, `rejected`, `held`, `cancelled`), `hold_reason` (nullable), `revision` | 6,000,000 paise and pending approval |
| Route | `route_id`, `request_id`, `vehicle_id`, `start_node` and `end_node`, `edges`, `distance_m`, `eta_ms`, `risk_ms`, `graph_revision`, `status` (`active`, `invalidated`, `completed`) | Open bypass `[[101,104,1]]` |
| Route result | `request_id`, `vehicle_id`, `route` (nullable), `reason` (nullable `NO_SAFE_ROUTE`), `graph_revision` | `route=null`, `reason=NO_SAFE_ROUTE` |
| Plan | `plan_id`, `revision`, `graph_revision`, `assignments` as order/vehicle/route ID triplets, `unassigned_order_ids`, `objective` (exact rational numerator and denominator) | Revision 2 with bypass assignment |
| Decision | `decision_id`, `seq` (committed event cursor), `run_id`, `sim_time_ms`, `agent`, `action`, `inputs_summary`, `rationale`, `alternatives_considered` (string list), `outcome`, `source`, `provider` (nullable), `model_id` (nullable), `causation_id` (nullable) | Route agent, source llm, command_code |
| Run | `run_id`, `scenario_id`, `mode`, `seed`, `graph_id`, `sim_time_ms`, `speed`, `status` (`paused`, `running`, `completed`), `last_seq` | S2, live_gemini, running |
| Command receipt | `run_id`, `accepted_seq`, `event_id` | The event committed by a command |
| Metrics | Run-scoped snapshot and comparison counts, percentage, ETA and diagnostics per [metrics](09_METRICS.md) | Null ETA for infeasible comparison |

### Updates and invariants

- Match units per SKU. Require `reserved <= stock` and `cargo <= capacity` for each SKU. Reserve stock and vehicle capacity once with a single state transaction. Pickup consumes reservation and removes stock exactly once. Rejection and cancellation release unconsumed reservations once. Cargo already loaded stays accounted for until delivery or an explicit transfer.
- Order creation above 5,000,000 paise yields `pending_approval`. Explicit approval moves it to `placed` and emits the placed event. A pickup dispatches and emits the dispatched event. Rejecting is terminal. Repeated delivery cannot increment delivered twice. A held order retains cargo and can resume with a new valid route.
- No route is active unless its directed edges are continuous and open or caution at the accepted graph revision. No-path results have no route and no ETA. If an edge closes while a vehicle traverses it, hold at the last simulated position and hold until that edge reopens, then re-evaluate continuation from the stored offset. This simulation excludes mid-edge reversing and rescue. The S2 fixture places the truck at a node before closure.
- Forecast-only hazard inference may add caution or risk. A fixture/operator closure event blocks an exact edge. If a physical road closure should block both directions, send its selected directed edge set explicitly.
- Keep aliases and unit definitions in fixtures and [scenarios](06_SCENARIOS.md). Runtime transition times use the sim clock. Live elapsed wall time is diagnostic and excluded from deterministic equality.

## Event envelope

```json
{"event_id":"32d5a12a-457a-4990-9cb8-66629caa01e1","seq":42,"run_id":"3d0b16aa-5d3b-42e6-a398-6a67c5bb1b11","sim_time_ms":10000,"type":"RoadBlocked","schema_version":1,"payload":{"edge":[101,104,0],"graph_revision":2,"hazard_id":"25d73616-416b-4233-b170-42b292e55c18"},"causation_id":null}
```

`seq` is a positive, monotonically increasing journal cursor across runs. Each event has an optional nullable parent `causation_id`. Use the run, sequence and causation ID to trace projections. Payloads below show required fields unless nullable is explicit.

| Type | Payload |
| --- | --- |
| ScenarioStarted | `scenario_id, mode, seed, graph_id` |
| SimControlChanged | `operation` (play/pause/speed), `status, speed`, `reason` (nullable, e.g. `scenario_milestone`) |
| SimulationTick | `delta_sim_ms` |
| WeatherObserved | `sample_id` |
| FloodRoadRequested | `edge, source` (scenario/operator) |
| RoadReopenRequested | `edge` |
| HazardUpdated | `hazard_id, severity, source, graph_revision` |
| RoadBlocked | `edge, graph_revision, hazard_id` |
| RoadCleared | `edge, graph_revision, hazard_id` |
| VehicleBreakdownRequested | `vehicle_id, source` (scenario/operator) |
| VehicleRepairRequested | `vehicle_id` |
| VehicleMoved | `vehicle_id, node_id` (nullable), `edge` (nullable), `offset_mm, route_id` (nullable) |
| VehicleBreakdown | `vehicle_id, route_id` (nullable) |
| VehicleAvailable | `vehicle_id` |
| SupplierStockoutRequested | `supplier_id, sku, available_quantity, source` (scenario/operator) |
| StockUpdated | `supplier_id, stock, reserved, revision` |
| StockOut | `supplier_id, sku, remaining_quantity, affected_order_ids` |
| DemandUpdated | `camp_id, demand, priority, source` (scenario/operator) |
| OrderQuoteRequested | `request_id, camp_id, items` |
| OrderQuoted | `quote_id, request_id, supplier_id, camp_id, items, total_paise` |
| RouteRequested | `request_id, vehicle_id, target_node` |
| RoutePlanned | `request_id, vehicle_id, route_id` (nullable), `reason` (nullable), `graph_revision` |
| RouteInvalidated | `route_id, vehicle_id, blocked_edge, graph_revision` |
| PlanCreated | `plan_id, revision, graph_revision` |
| PlanRevised | `plan_id, revision, graph_revision, replaced_plan_id, trigger` |
| OrderPlaced | `order_id, reservation_id, total_paise` |
| OrderDispatched | `order_id, vehicle_id, items` |
| ApprovalRequested | `order_id, total_paise, threshold_paise` |
| OrderApproved | `order_id, revision` |
| OrderRejected | `order_id, revision` |
| OrderCancelled | `order_id, reason, revision` |
| CargoTransferred | `order_id, from_vehicle_id, to_vehicle_id, items, node_id, revision` |
| ArrivalReached | `order_id, vehicle_id, stop` (pickup/dropoff) |
| DeliveryHeld | `order_id, vehicle_id` (nullable), `reason, revision` |
| DeliveryCompleted | `order_id, vehicle_id, camp_id, items` |
| DecisionRecorded | `decision_id, agent, action, source, provider` (nullable), `model_id` (nullable) |

## SQLite, idempotency and fixtures

| Table | Key and indexes | Data and write boundary |
| --- | --- | --- |
| runs | PK run_id, active run pointer in `app_state` | Run model and its last committed cursor. |
| events | PK seq, unique event_id, index run_id/seq | Envelope and JSON payload. Insert in the same transaction as domain state. |
| commands | PK request_run_scope/idempotency_key | Use the requested run ID for scoped commands and a distinct global start scope for new run commands. Store the normalized HTTP method, path and body fingerprint and original status/receipt. A mismatched retry conflicts. Check the stored receipt before validating the active run. |
| agent_consumption | PK run_id/agent/event_id | Record consumption in the same transaction as resulting state changes and emitted events. |
| suppliers, camps, vehicles | PK run_id/entity_id | State and revision. Item quantities in versioned JSON maps. |
| reservations, orders, quotes | PK run_id/record ID, index order status and reservation order | State, revisions and relationships. Use one transaction for order and reservation changes. |
| hazards, weather_samples, road_status | PK run_id/record ID or directed edge | Hazard, weather, and edge revision. Graph shapes remain in the pinned graph data. |
| routes, plans, decisions | PK run_id/record ID, index decisions by run/sim time | Versioned content for state, audit, and dashboard. |

Enable foreign keys and WAL. Read snapshots at one journal cursor. Synchronous command response means the initial event committed, with later agent work observable over SSE. Protect model operations with a bounded timeout and revision checks before commit.

Seed files `suppliers.json`, `camps.json`, and `vehicles.json` each use `{schema_version, graph_id, items:[...]}` and their corresponding model fields excluding runtime IDs/positions that the loader derives from the initial node. Use simulation labels and reject missing graph nodes. Load the same fixtures for any profile of a scenario. Store versioned weather data as `{schema_version, samples:[...]}`.

Record JSONL as one header `{kind:"header", schema_version:1, scenario_id, graph_id, graph_sha256, seed, initial_state}`, one `{kind:"event", event:{...}}` per committed event in order, and a footer `{kind:"end", event_count, final_state_sha256}`. Replay validates the header and final projection, uses local assets, and creates a separate run identity and SSE sequence while preserving origin metadata. Deterministic test recording uses isolated DBs and seeded IDs or compares canonical exports with volatile IDs, cursor and wall diagnostics removed.

## Cross-check

The [OSMnx reference](https://osmnx.readthedocs.io/en/stable/user-reference.html) motivates keyed edges. The API and [agent specs](03_AGENT_SPECS.md) consume the same event registry. Tests verify wire validation, idempotency, old-revision rejection, replay and edge exclusion.
