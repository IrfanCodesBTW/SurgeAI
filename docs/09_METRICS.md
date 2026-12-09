# Scorecard and planning metrics

## Evidence and decision

Can an examiner tell whether the agents improved delivery without confusing a projected route with supplies already received? [Humanitarian logistics research](https://onlinelibrary.wiley.com/doi/10.1016/j.jom.2013.06.002) gives a reason to expose delayed or unmet demand alongside transport cost. We use explicit demo priority weights and compute output from committed domain state and event IDs. Scope and data provenance are in the [PRD](01_PRD.md) and [data contracts](04_DATA_CONTRACTS.md). The weights and coefficients are simulation settings.

## Demand and fulfilment

Let `need[c,i]` be cumulative accepted demand for camp `c` and item `i` through the snapshot. Let `D[c,i]` be committed deliveries matched to that demand, capped at `need[c,i]`. For an item with positive total demand, report:

| Metric | Formula |
| --- | --- |
| Delivered quantity | `delivered_i = Σ_c D[c,i]` in the item's own unit |
| Unmet quantity | `unmet_i = Σ_c (need[c,i] - D[c,i])` |
| Actual fulfilment by item | `100 × delivered_i / Σ_c need[c,i]` |
| Priority-weighted fulfilment by item | `100 × Σ_c(w[c] × D[c,i]) / Σ_c(w[c] × need[c,i])` |
| Overall actual or weighted fulfilment | Arithmetic mean of the corresponding unrounded item percentages for commodities with a positive denominator |

Priority 1 weighs 3, priority 2 weighs 2, priority 3 weighs 1. Quantities always retain their own unit and percentages are averaged across items, so a litre and a kit are never added. Show `null` and render “—” when there is no denominator. Keep full precision in calculations and round displayed percentages to at most one decimal. Group the same amounts by camp and priority for detail. A booked or loaded quantity increases projected coverage only, until a delivery commit increases actual coverage.

## ETA and planning objective

For an active delivery with a feasible route, ETA is the remaining travel duration from the snapshot position through the route's exact directed edges, including any remaining fraction of the first edge. Store and compare integer milliseconds. Recompute ETA before commit when re-evaluating a route. A plan with no usable route has no ETA. Display `null` as “Infeasible” for an invalid or held route. Average and maximum ETA include only active deliveries with valid routes, and both are null for an empty set. Report held count next to ETA to make omissions visible.

Reject candidates that use blocked edges, oversubscribe stock or capacity, or depend on dispatch before approval. A held job is feasible as a state with zero projected deliveries for that job. For valid candidate plans over one frozen snapshot:

- `covered[c,i]` is the sum of already delivered and projected feasible units within the evaluation horizon, capped by demand. The frozen plan uses the same horizon for every feasible candidate. It excludes held or unapproved jobs.
- For each active commodity, `U_i = Σ_c(w[c] × (need[c,i] - covered[c,i])) / Σ_c(w[c] × need[c,i])`. `U` is the unrounded mean of those fractions and is 0 when demand is empty.
- `E` is the sum of valid outstanding delivery ETA seconds. `R` is summed risk exposure in effective risk seconds. For traversed edge portions, add `remaining_ms × risk_bps / 10,000,000`, where risk 0 is nominal and risk 10000 contributes one risk second per travel second.
- Minimise `U + 0.0001 × E + 0.001 × R`. The two coefficients are demo defaults. For stable ordering and comparisons, use rational or fixed-point arithmetic and only round for UI display. Tie-break by projected priority coverage, ETA, then stable assignment IDs and keyed-edge sequences.

For a currently valid plan with old objective `old` and candidate score `new`, require `new < old` and `100 × (old - new) >= REPLAN_MIN_GAIN_PERCENT × old`. The default minimum gain is 5%. If `old = 0`, retain that valid plan. A newly invalid plan bypasses hysteresis and enters deterministic reroute or hold. A route invalidated by a closure is never assigned a numeric old objective in the comparison card.

## Counters and time

| Metric | Definition |
| --- | --- |
| Replans | Count unique committed `PlanRevised` events per run. Initial `PlanCreated`, duplicates, skipped candidates and speculative alternatives contribute zero. A multi-trigger batch with one final commit contributes one. |
| Hazard reroutes | Count unique (revision, affected order) pairs whose former usable route was invalidated by a hazard and whose committed replacement has a different valid keyed edge sequence. Holding an order is tracked separately. |
| Time to replan | Event-to-commit simulated duration is `max(0, committed_sim_ms - oldest_coalesced_trigger_sim_ms)`. Live wall latency, where available, is monotonic elapsed time from ingest to commit for that batch. Keep the two metrics separate. Real wall measurements live in telemetry so deterministic logs do not vary across identical inputs. Report count, last and max in their named units. |
| Orders placed and approved | Count unique orders with committed `OrderPlaced` and `OrderApproved` events respectively. A pending approval is not yet placed. A successful manual approval emits `OrderApproved` before `OrderPlaced`. Document whether the order has since been cancelled, rejected or superseded. Count each at most once per run despite API retries. |
| LLM attempts, responses and fallbacks | Count outbound calls (initial plus retry), schema-valid responses selected by the running provider, and final deterministic fallback decisions separately. A successful response logged under a provider must trace to its real invocation. Offline scripted decisions have source `rule` and zero outbound attempts. Replay shows recorded provenance and contributes no new provider calls. |

## Before and after

Compare the old and revised plan against the same frozen post-trigger graph, cargo, demand, inventory, simulation timestamp and deadline. Current deliveries appear in both projections. A booked route invalid on that graph projects zero additional units for the affected job and has null ETA. Compute the percentage-point change as `after_pct - before_pct`. Show the pre-disruption ETA separately if helpful. Never present the comparison as a claim about actual future road safety.

In S2 at 10000 ms, the truck is at J with 100 L for C01. Key 0 is already blocked and key 1 is open. Compare through 45000 ms, so the evaluation window is 35000 ms.

| Quantity | Old plan on post-closure graph | Committed replacement |
| --- | ---: | ---: |
| Projected eligible water delivery | 0 L | 100 L |
| Actual water delivered at capture | 0 L | 0 L |
| Projected fulfilment | 0% | 100% |
| Projected priority-weighted fulfilment | 0% | 100% |
| Remaining ETA, average and max | null | 20000 ms |
| Objective | null | 0.002 |

This yields +100 percentage points in projected water coverage, one hazard reroute, and zero simulated milliseconds of replan latency. The live wall latency is measured independently. At 30000 simulated ms, actual water coverage becomes 100%. Validate these hand-worked figures using the [scenario fixture](06_SCENARIOS.md). Recalculate reference ETAs when binding the fixture to Hyderabad roads for the real-map demo.

## Metrics payload

The snapshot is run-scoped even if transport sequences increase globally. `GET /metrics` supplies the envelope in [API specification](05_API_SPEC.md). Decimal percentages are JSON numbers. Quantities, counts, and simulation durations use nonnegative JSON integers. Unavailable metrics use null. Each block is one coherent persisted snapshot.

| Block | Fields |
| --- | --- |
| `current` | `items` (list sorted by item), `fulfilment_pct`, `weighted_fulfilment_pct`, `avg_eta_ms`, `max_eta_ms`, `held_order_count`, `replan_count`, `hazard_reroute_count`, `last_replan_sim_ms`, `max_replan_sim_ms`, `last_replan_wall_ms`, `max_replan_wall_ms`, `orders_placed`, `orders_approved`, `llm_attempts`, `llm_valid_responses`, `fallback_decisions`. Mean ETA rounds to the nearest whole millisecond. Wall time is null in deterministic replay and remains out of its canonical log. |
| `current.items[]` | `item`, `unit`, `demand_quantity`, `delivered_quantity`, `unmet_quantity`, `fulfilment_pct`, `weighted_fulfilment_pct`. |
| `comparison` | `capture_sim_time_ms`, `deadline_sim_time_ms`, `before`, `after`, `fulfilment_delta_pp`. `before` and `after` each contain `projected_fulfilment_pct`, `projected_weighted_fulfilment_pct`, `avg_eta_ms`, `max_eta_ms`, `objective`, and `infeasible_order_count`. |
