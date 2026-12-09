# Efficiency measurements (round 2)

## Frontend

| Metric | Before | After |
| --- | --- | --- |
| Main JS chunk | 478.12 kB (143.15 kB gzip), single chunk | 308.52 kB (94.04 kB gzip) |
| Map chunk | n/a | 171.56 kB (50.52 kB gzip), loaded on demand |
| Unused axe asset | 559,816-byte frontend/public/axe.min.js copied to dist | removed; axe-core remains a devDependency |
| Production dist | ~1.2 MB | 612K	frontend/dist |

Command: `npm --prefix frontend run build` and `python3 scripts/check_bundle.py` (max chunk 350,000 bytes).

## Backend

| Metric | Before | After |
| --- | --- | --- |
| Commands with decisions | two `store.append` calls and a middle decision-row write | one transaction that writes events, decision rows and state |
| Full state writes per command | 2 | 1 |
| Backend tests | 43 | 53 |
| S2 ETA | 209,936 ms | 209,936 ms (test_bound_s2) |
| Replay events / snapshots | 527 / 262 | 527 / 262 |

The re-recorded replay after the transaction change was compared with the committed recording using normalized events and snapshots: event signatures, normalized payloads, snapshot times and snapshot states are equal. The file was then restored because only run-scoped UUIDs differ.

## Container

| Metric | Value |
| --- | --- |
| Image size | 347637983 bytes |
| Runtime UID | 10001 |
| Smoke test | PASS (readyz, index, S2, flood, SSE, replay, replay read-only) |

## Not changed

- SSE still polls SQLite every 150 ms. At demo scale with one dashboard this was not measured as material; switching to an in-process notify would touch the cursor and heartbeat contract.
- Graph data remains 19 MB GraphML plus 11 MB GeoJSON. Deriving one from the other needs a routing-equivalence proof; skipped to protect the S2 result. See TRADEOFFS.md.
