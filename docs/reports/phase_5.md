# Phase 5 verification

This checkpoint exposes the deterministic runtime through FastAPI, including idempotent commands, authoritative snapshots, decisions, metrics, local road geometry, and the durable SSE cursor.

## Implemented

- Scenario start/reset, play/pause/speed, flood, stock-out, breakdown, repair, new-demand, road-clear, and approval/rejection commands.
- Required `Idempotency-Key` handling with method/path/body fingerprints, stored status/response receipts, exact retry replay, and `409 IDEMPOTENCY_CONFLICT` on changed requests.
- Consistent `GET /state` projection with run, controls, vehicles, suppliers, camps, hazards, routes, orders, reservations, weather provenance, provider readiness, available modes, and approval threshold.
- Decision and metrics read endpoints.
- Durable journal SSE with `Last-Event-ID`, snapshot requirement control events, 15-second heartbeats, run isolation, and cursor deduplication.
- Local attributed `/map/roads` geometry endpoint.
- Background simulation clock whose interval follows 1x, 5x, and 20x without changing integer simulation ticks.
- Stable error envelope for domain and validation failures.

## Verification

```text
ruff check --no-cache app tests        PASS
mypy                                   PASS (37 source files)
pytest                                 31 passed
```

API tests cover start/state, decisions, metrics, idempotent replay, changed-payload conflict, missing key, unavailable live mode, duplicate flood conflict, and first SSE event delivery.

## Additional contracts recorded in code

- `/events/road-clear` and `/events/vehicle-repair` implement the recovery operations required by scenario boundary variants and repair state.
- `FloodRoadCommand` can carry an optional exact `edges` list for same-revision bridge groups while preserving the single-edge contract used by the presenter.
- In replay mode, play/pause/speed remain available; simulation and approval mutations return `409`. Replay artifact support is completed with the recorded fixture in hardening.
