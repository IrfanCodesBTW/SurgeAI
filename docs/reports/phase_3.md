# Phase 3 verification

This checkpoint adds the deterministic simulation and the S1-S5 acceptance engine, including the hero S2 closure, alternate keyed edge, fixed-position movement, stockout resourcing, cargo transfer, composite incidents, approval extension, and committed delivery effects.

## Implemented

- The ten-node synthetic directed fixture from the scenario specification, with separate bridge keys and disconnected passive nodes.
- S1-S5 initial snapshots and scripted same-time inputs.
- Integer-millisecond movement over exact keyed edges, including partial-edge position and blocked-edge holds.
- S2 automatic junction milestone at 10,000 ms before bridge entry.
- Immediate invalidation and same-tick replan to key 1; both closed keys produce a hold with cargo retained.
- S3 stockout cancellation and S02/V02 replacement.
- S4 deterministic V03 cargo transfer, leaving V04 idle.
- S5 composite stockout, two-edge closure, added demand, held C01, and 80 L delivery to C02.
- S2 ₹60,000 medical order remains pending until manual approval, then dispatches once.
- Committed delivery updates, counters, provenance decisions, and same-snapshot comparison metrics.

## Verification

```text
ruff check --no-cache app tests                PASS
mypy                                           PASS
pytest tests/test_scenarios.py tests/test_data.py
  10 passed
make check (integration working tree)          27 passed; frontend 1 passed; build/data pass
```

Observed scenario outcomes:

| Scenario | Observed |
| --- | --- |
| S1 | 100 L delivered at 20,000 ms; 100% actual and weighted; 0 replans/reroutes |
| S2 | junction pause at 10,000; bypass `[2,3,1]`; delivery at 30,000; before ETA null; after ETA 20,000; objective 0.002; 1 replan/reroute |
| S3 | 100 L delivered at 25,000; S01 water and reservations zero; 1 replan |
| S4 | 100 L delivered at 20,000 through V03; V01 broken/empty; V04 idle |
| S5 | 80/200 L delivered (40%); weighted 20%; 120 L unmet; 1 composite replan; 0 hazard reroutes |
| S2 extension | 6,000,000 paise pending; no movement before approval; approved once and delivered |

The committed integration working tree had 27 passing backend tests and one passing frontend scaffold test when this phase was recorded. Later phases replace the placeholder dashboard and extend the API tests.
