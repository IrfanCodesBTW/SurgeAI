# API specification

FastAPI exposes one local dashboard API. Use a same-origin reverse proxy in development and a same-origin static build for the demo. Requests and responses use UTF-8 JSON, apart from the event stream. The API serves the active run and binds to loopback by default. Use the domain models in [data contracts](04_DATA_CONTRACTS.md) and the calculations in [metrics](09_METRICS.md).

## Command rules

- Every POST takes a unique `Idempotency-Key` header. Scope the key to the request run ID. Scenario starts use a global scope. Store the HTTP method, path and canonical JSON body fingerprint, status, and response in the transaction that applies the action and appends its events. A repeat returns the stored response. Reuse of the key with a different request returns `409 IDEMPOTENCY_CONFLICT`. The client reuses a key when retrying after losing a response.
- POST bodies for an active run include `run_id`. A stale run returns `409 STALE_RUN` before applying a new action. Look up a recorded result in the original request scope first so an exact retry of a successful reset still returns its new run ID.
- A successful command response identifies the committed transition. Use `200` for controls and approvals and `202` for event injection, where the receipt confirms acceptance and the stream carries the resulting agent work. Read `GET /state` to obtain the authoritative state after a snapshot is required.
- In `replay`, allow play, pause, and speed controls. Reject incident injection, reset, and approval changes with `409 REPLAY_READ_ONLY`. Scenario start creates a new transport run after validating the local recording. Replay emits recorded domain facts with fresh transport sequence IDs so reconnect rules still apply.
- Units and identifiers follow [data contracts](04_DATA_CONTRACTS.md). Use integer simulation milliseconds, prices in paise, and integer keyed directed edges in the form `[u,v,key]`. Use domain IDs for vehicles, suppliers, and camps. Coordinates use WGS84 `[lon,lat]` decimal degrees. Include the versioned data-contract projection for vehicles, suppliers, camps, hazards, routes, orders, and provenance. Omit credentials from payloads and validation errors.

A command receipt includes the new or active `run_id`, `accepted_seq` for the committed command event, and that event’s `event_id`. The same shape applies to 200 and 202. A transition may generate more events after its receipt.

```json
{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d","accepted_seq":41,"event_id":"ec31e9ae-4095-4da0-ab34-1a8157487516"}
```

## Read endpoints

| Endpoint | Input and semantics | Response example |
| --- | --- | --- |
| `GET /state` | Returns one consistent projection with the cursor read in the same snapshot. Include runtime mode, simulation controls, current map entities, active routes, pending approvals, data provenance, and provider readiness without credentials. No active scenario is a valid empty state. | `{"schema_version":1,"run_id":null,"last_seq":0,"scenario_id":null,"mode":null,"seed":null,"graph_id":null,"sim_time_ms":0,"status":null,"speed":1,"vehicles":[],"suppliers":[],"camps":[],"hazards":[],"routes":[],"orders":[]}` |
| `GET /decisions` | `run_id` required. Optional `after_seq` is exclusive and defaults to 0. Optional `limit` defaults to 50 and accepts 1–200. Sort ascending by sequence. Decisions carry `decision_id`, `run_id`, `sim_time_ms`, `agent`, `action`, `inputs_summary`, `rationale`, `alternatives_considered`, `outcome`, `source`, `provider`, `model_id`, and `causation_id` as defined in the data contract. | `{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d","items":[],"next_after_seq":null}` |
| `GET /metrics` | `run_id` required. Return the current persisted scorecard and the most recent same-snapshot comparison when one exists. Tag pending and infeasible results per the metrics contract. | `{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d","sim_time_ms":0,"current":null,"comparison":null}` |
| `GET /stream` | Subscribe with `run_id` and `after_seq` from the latest snapshot. On EventSource reconnect, the `Last-Event-ID` header overrides `after_seq`; a non-integer or negative value returns `400 INVALID_CURSOR`. Stream in strictly increasing order. | See [stream contract](#stream-contract). |
| `GET /map/roads` | Return the locally bundled, attributed GeoJSON edge layer used by the offline dashboard. No public tile request is required. | `application/geo+json` FeatureCollection |

The empty metrics response above is valid before the first scorecard frame. The populated response uses the metric fields in [metrics](09_METRICS.md).

## Scenario and clock controls

| Endpoint | JSON request example | Successful response |
| --- | --- | --- |
| `POST /scenarios/{name}/start` | For `/scenarios/S2/start`, `{"mode":"live_groq","seed":73}`. Select one of `live_groq`, `live_deepseek`, `live_gemini`, `offline_sim`, or `replay` before starting. Optional seed is the scenario default when omitted. | `200` receipt with new run ID. Initialize at simulation time 0, paused at 1×. The client refreshes state then subscribes to the new run. |
| `POST /sim/play` | `{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d"}` | `200` receipt. Setting play again leaves the clock state unchanged. |
| `POST /sim/pause` | `{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d"}` | `200` receipt. Setting pause again leaves the clock state unchanged. |
| `POST /sim/speed` | `{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d","speed":5}` | `200` receipt. Accept `1`, `5`, `20`. Speed affects presentation and clock tick delivery. |
| `POST /sim/reset` | `{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d"}` | `200` receipt with new run ID. Preserve scenario, seed, and selected mode. Reset time, create new state, and refresh the subscription. |

A missing selected live provider credential or an unavailable replay file prevents scenario start with `503 MODE_UNAVAILABLE`. Mid-run provider failure leaves the run active and yields explicitly labeled fallback decisions.

## Event injection

Requests are demo controls for fabricated incidents. Validate existence and permissible state of each target. Committed events record the operator or fixture source assigned by the server and the run clock at acceptance. The UI exposes flood injection and models the other event families for scripted scenario actions.

| Endpoint | JSON request example | Successful result |
| --- | --- | --- |
| `POST /events/flood-road` | `{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d","edge":[2,3,0]}` | `202` receipt. Affected route occurrences get recomputed from the latest position. A fresh request for an already blocked edge returns `409 ROAD_ALREADY_BLOCKED`. |
| `POST /events/supplier-stockout` | `{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d","supplier_id":"S01","sku":"drinking_water","available_quantity":0}` | `202` receipt. Only `available_quantity:0` is valid for a stockout. Set on-hand quantity for the SKU to zero through the inventory transaction and reconcile reservations according to the inventory contract. |
| `POST /events/vehicle-breakdown` | `{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d","vehicle_id":"V01"}` | `202` receipt. Record the breakdown and recompute affected assignments. |
| `POST /events/new-demand` | `{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d","camp_id":"C02","sku":"medical_kits","quantity":60}` | `202` receipt. Add the requested quantity to the camp demand in the SKU’s native unit. Publish the resulting full demand and priority in `DemandUpdated`. Deduplicate repeated commands by idempotency key. |
| `POST /events/road-clear` | `{"run_id":"…","edge":[2,3,0]}` | `202` receipt. Reopen the exact directed edge and allow future route evaluation. |
| `POST /events/vehicle-repair` | `{"run_id":"…","vehicle_id":"V01"}` | `202` receipt. Mark the simulated vehicle available without duplicating cargo. |

A flood command may include an optional `edges` array for a same-revision bridge group. The primary `edge` remains the road the operator selected, and every emitted `RoadBlocked` refers to an exact directed key.

The first committed request event is `FloodRoadRequested`, `SupplierStockoutRequested`, `VehicleBreakdownRequested`, or `DemandUpdated`, respectively. Start and reset commit `ScenarioStarted`, clock controls commit `SimControlChanged`, and approvals and rejections commit `OrderApproved` or `OrderRejected`. These events supply the IDs in the command receipt.

Examples use synthetic S2 edge and entity IDs. The bound map fixture supplies the corresponding graph IDs during the demo. Scenario fixtures provide the IDs used in the application and demo.

## Approval decisions

| Endpoint | JSON request example | Successful result |
| --- | --- | --- |
| `POST /orders/{id}/approve` | For `/orders/5a699bf2-fca5-4554-b495-92436e24593d/approve`, `{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d"}` | `200` receipt. Revalidate feasibility, record approval, and move the order to `placed`. Emit `OrderPlaced` after approval and `OrderDispatched` when pickup commits. |
| `POST /orders/{id}/reject` | For `/orders/5a699bf2-fca5-4554-b495-92436e24593d/reject`, `{"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d"}` | `200` receipt. Record rejection and release held resources. |

Approve and reject transition only from `pending_approval`. Apply the transition and release or dispatch eligibility changes in one transaction. Return `409 ORDER_NOT_PENDING` for an incompatible second decision and `409 ORDER_NOT_FEASIBLE` if approval can no longer satisfy hard constraints. Responses from exact idempotent retries preserve the outcome of the original transition. Auto-approval is disabled for the showcase.

## Stream contract

Use `text/event-stream` with `Cache-Control: no-store`. The server sends typed domain envelopes as default SSE messages. Use decimal `seq` as `id`. A no-event period sends a comment heartbeat every 15 wall-clock seconds. Heartbeats carry no event ID. A client updates its cursor only after processing an event and ignores duplicate or older sequence IDs.

```text
id: 42
data: {"event_id":"6dfad248-bc79-4f60-a458-5dc6de535354","seq":42,"run_id":"9d7e6ca0-12d3-46be-a57d-a58a6292d41d","sim_time_ms":10000,"type":"RoadBlocked","schema_version":1,"causation_id":null,"payload":{"edge":[2,3,0],"graph_revision":2,"hazard_id":"905a6c8e-24be-419c-a4bd-c731718bde33"}}

: heartbeat
```

Register the subscriber before scanning the outbox or use a poll over the same ordered persisted cursor so events arriving across the history/live boundary are delivered. Send only events for the requested run. A cursor outside the retained history, a future cursor, or a changed active run sends the SSE control event `snapshot_required` with payload `{"reason":"run_changed"}` or `{"reason":"gap"}`, and closes the stream. The browser closes the old subscription, fetches `GET /state`, and opens a new stream from the returned cursor. This transport notification is distinct from domain events.

## Errors and validation

```json
{"error":{"code":"STALE_RUN","message":"Reload the active run before retrying.","details":{}}}
```

| Status | Cases |
| --- | --- |
| 400 | Missing idempotency key, malformed SSE cursor |
| 404 | Unknown named scenario or target ID |
| 409 | Stale run, replay mutation, reused key with changed payload, inactive order state, or infeasible approval |
| 422 | Invalid body, speed, mode, SKU, or edge key |
| 503 | Required live configuration or replay artifact unavailable at startup |

## Evidence and checks

- The source brief calls for a Reject control and only lists the approval endpoint. The rejection route above resolves the gap. Exercise both outcomes and replay retries in the [test plan](08_TEST_PLAN.md).
- A reconnect must recover after a dashboard disconnect without repeating side effects. Use a persisted cursor, a versioned event envelope, and an atomic snapshot. Validate resume and gap recovery using the browser's event stream behavior. [WHATWG Server-Sent Events](https://html.spec.whatwg.org/multipage/server-sent-events.html)
- The forecast may change during judging. In S2 the bridge closure is injected from a known fixture and distinguished from live weather data. Use [scenarios](06_SCENARIOS.md) to compare both live provider modes against the same event sequence.
