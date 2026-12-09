# Phase 2 verification

This checkpoint adds the typed contracts, durable SQLite journal, command receipts, state model, safe keyed routing, metrics primitives, and deterministic routing/event tests.

## Implemented

- Domain and wire models for runs, suppliers, camps, vehicles, orders, reservations, routes, plans, decisions, metrics, events, commands, and responses.
- A 36-event registry with exact payload-key validation and schema version 1.
- SQLite WAL journal with atomic run-state + event commit, global sequence cursor, command receipts, active-run pointer, and decision rows.
- A stable keyed directed graph abstraction with explicit closure state, deterministic Dijkstra tie ordering, ETA, distance, risk, and no implied reverse edge.
- Serializable authoritative run state and typed API errors.

## Verification

```text
ruff check --no-cache app tests        PASS
mypy (explicit package bases)          PASS (34 source files)
pytest tests/test_events.py            4 passed
pytest tests/test_routing.py           7 passed
```

Routing checks cover the open bridge, keyed bypass after closure, no reverse path, complete disconnection, exact-key cost calculation, and graph mutation isolation. Event checks cover registry completeness, unknown/missing payload fields, and schema version acceptance.

## Known boundary

The normalized entity tables listed in the original data-contract design are represented by the authoritative serialized run state in `runs.state_json` for this demo, with the durable event journal, command receipts, active run, and decisions in dedicated SQLite tables. The behavior and transaction boundary are verified; a later migration can split entity projections into separate tables without changing the wire contracts.
