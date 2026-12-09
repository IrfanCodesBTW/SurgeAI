# Scenario specification

## Evidence and scope

Can the same inspectable inputs reproduce the decisions, even if a provider is offline? The [master prompt](planning/MASTER_PROMPT.md) requires five scenarios, and the [research note](planning/Surge%20AI%20Research%20and%20API%20Requirements.md) shows why forecast, route risk and closures must stay separate. Use a small fixed graph for hand calculations and acceptance tests. The judged dashboard uses the cached Hyderabad graph. During Phase 1, bind the demo to a bridge and alternate route in that graph and record their edge IDs and expected ETAs. The exact figures below apply to the synthetic acceptance fixture. The dashboard may promise those same figures only after its route costs are verified in the bound scenario.

All supply, camp, vehicle, closure and local risk fixtures here are simulated. The assigned remote models provide explanations only. A captured weather observation and a scenario closure have distinct provenance.

## Shared synthetic fixture

All scenarios use seed 73, unique run IDs and the same sorted ID order. Each scenario starts from its declared snapshot. IDs below are literal fixture IDs. Source order is input for deterministic scenario scheduling, never a random tie breaker. At each simulation time, apply external inputs in their listed order, reconcile all affected resources, then make a single final planning decision for the batch. Apply an explicit hard invalidation before advancing the truck beyond the closure. Advance with 1000 ms ticks. Position offset and route durations use the unit rules in [data contracts](04_DATA_CONTRACTS.md). Scenario timestamps name the `sim_time_ms` field. Use `live_groq`, `live_deepseek`, `live_gemini`, `offline_sim`, and `replay` as the five mode IDs.

### Graph

The graph is directed. There are no implied reverse edges. Human-readable node aliases map to integer IDs for storage and the API. Use P=1, J=2, C=3, Q=4, D=5, P3=6, P4=7, E=8, F=9 and G=10. For example, the bridge tuple `(J,C,0)` serializes as `[2,3,0]`. Test coordinates are arbitrary and are never published as road locations. All risk penalties start at zero. Exact timings use 10 metres per second for the shared edges.

| Edge tuple | Length in metres | Travel ms | Use |
| --- | ---: | ---: | --- |
| `(P,J,0)` | 100 | 10000 | S01 to junction |
| `(Q,J,0)` | 100 | 10000 | S02 to junction |
| `(J,C,0)` | 100 | 10000 | Bridge |
| `(J,C,1)` | 200 | 20000 | Bypass |
| `(Q,D,0)` | 150 | 15000 | S02 to C02 |

Passive fixture nodes `P3`, `P4`, `E`, `F`, and `G` are disconnected placeholders for inactive entities and must never appear in a route. Before the dashboard is recorded, every supplier, vehicle and camp in the real dataset will be bound to a node in the real graph.

### Defaults

All items have integer counts in their own unit. Drinking water is measured in litres. Food kits, medical kits and blankets are counts. Listed prices are integer paise per unit. S01 and S02 carry `drinking_water` at 1000 paise/L, S02 carries `medical_kits` at 100000 paise/kit. All unlisted item balances and demands are zero. Reservations specified below are part of on-hand, whereas already picked-up quantities belong to vehicle cargo. Unlisted reservations and cargo are zero. Scenario counter totals reset per run. Transport event sequences may continue increasing across run boundaries, as defined in [data contracts](04_DATA_CONTRACTS.md).

| Entity | Node | Stock, demand, or capacity |
| --- | --- | --- |
| S01 | P | 100 L |
| S02 | Q | 100 L, 60 medical kits |
| S03 | P3 | 0 |
| S04 | P4 | 0 |
| C01 | C | Priority 1, population 120, request 100 L |
| C02 | D | Priority 3, population 100, request 0 |
| C03 | E | Priority 2, population 60, request 0 |
| C04 | F | Priority 2, population 40, request 0 |
| C05 | G | Priority 3, population 20, request 0 |
| V01 | P | Capacity 100 L, 0 kits |
| V02 | Q | Capacity 100 L, 60 medical kits |
| V03 | P3 | Capacity 100 L, 0 kits |
| V04 | P3 | Capacity 100 L, 0 kits |
| V05 | P4 | Capacity 100 L, 0 kits |
| V06 | P4 | Capacity 100 L, 0 kits |

Fleet fixtures use an available idle state unless otherwise declared. All moving vehicles use the edge's travel time with a multiplier of 1. Slots with zero capacity cannot accept cargo of that commodity. Co-located eligible vehicles are chosen deterministically by ID after comparing feasible score and ETA. Stock and demand transitions always use atomic writes.

## Timed scripts and expected outcomes

All fixture timing and quantities are assertions in [test plan](08_TEST_PLAN.md) and downstream projections are calculated in [metrics](09_METRICS.md). Window starts at `sim_time_ms=0`, and reporting closes at `sim_ms=45000` unless stated. Fixture live-provider outcomes may vary in prose. Domain state, routed edges, quantities, approvals and counter effects must agree across model modes for this scenario set.

| ID | Initial snapshot | Inputs and expected dispatch behavior | Outcome by reporting close |
| --- | --- | --- | --- |
| S1 | At 0 allocate O01 to S01/V01 for all 100 L, immediately load 100 L from the reservation, depart P. | No disruptions. Use `(P,J,0)` then `(J,C,0)`, reach C at 20000 and deliver. Start-time remaining ETA is 20 seconds. | Delivered 100/100 L and 100% weighted, 0 revisions, 0 hazard reroutes, 1 order created and 0 approved. |
| S2 | Same starting allocation and load as S1. | At 10000 V01 reaches J. Before entering its next edge, block `(J,C,0)` with the flood API or scripted input. `RoadBlocked` causes `RouteInvalidated`, then `RoutePlanned` for open key 1 and a committed `PlanRevised` for O01. All four carry the same simulation timestamp. Deliver at 30000. | Delivered 100/100 L and 100% weighted, 1 revision, 1 hazard reroute, 1 order created and 0 approved. Frozen comparison is 0→100% reachable projected volume, with before ETA null (infeasible), after ETA 20 seconds. |
| S3 | At 0 reserve all 100 L against O01 at S01, V01 remains unloaded at P. Schedule its pickup at 10000. | At 5000 set S01 available physical stock for the item to zero and invalidate the unmet reservation atomically. Cancel O01, place replacement O02 from S02, reassign V02 and load 100 L at Q. Use `(Q,J,0)`, `(J,C,0)`. Cancel O01's scheduled pickup, deliver at 25000. | Delivered 100/100 L and 100% weighted, 1 revision, 0 hazard reroutes, 2 orders created (only O02 fulfilled), 0 approved. S01 has zero water and zero live reservations. |
| S4 | Same as S1, except V03 and V04 start at J with identical capacities. | At 10000 pause V01 at J via injected breakdown before bridge entry. Deterministically choose V03 over V04, transfer 100 L of actual cargo at this same node, release the failed vehicle assignment, operate O01 on `(J,C,0)`, deliver at 20000. Cargo never exists in both vehicles after commit. | Delivered 100/100 L and 100% weighted, 1 revision, 0 hazard reroutes, 1 order created and 0 approved. V01 remains broken and empty, V04 remains idle. |
| S5 | S3 pending-pickup snapshot. Override S02 drinking-water stock to 80 L. | At 5000 flood both `(J,C,0)` and `(J,C,1)`, set S01 stock to zero, and add 100 L demand C02. Process the three inputs as one batch. Hold C01 with no feasible route, release the invalid reservation and cancel O01. The unmet destination remains visible. Reserve and load the 80 available L against new O02, dispatch V02 Q→D, deliver at 20000. | Delivered 80/200 L = 40% and weighted 80/400 = 20%. Leave 120 L unmet, 1 composite revision, 0 hazard reroutes because the C01 job is held, 2 orders created, 0 approved. No duplicate reservation from the three triggers. |

The threshold counts approval-eligible orders by amount strictly above 5000000 paise. Automatic low-value release contributes no manual approvals. If a scenario repeats a start, it gets a new run ID. Rerunning with identical inputs produces the same semantic event order, time, and domain IDs. Fresh run IDs and global offset sequences are transport metadata.

### S2 hero detail

1. Sim time 0 through 9999: V01 is dispatched P→J→C. Its pre-event remaining bridge ETA reaches 10000 ms at J.
2. At 10000: stop at J, select the bridge key `(J,C,0)` and apply the simulated flood. Create frozen comparison state with the bridge already blocked, V01 at J with 100 L, outstanding demand of 100 L and unchanged stock. Assess the old route against these hazards and mark it infeasible before evaluating alternatives.
3. In presenter-controlled mode pause on arrival at J before processing any bridge entry. Inject the closure while paused, show the committed reroute, then resume. In the headless script the timed event is injected automatically. Keep V01, O01, cargo and destination. Select open key `(J,C,1)`, commit once, publish the reroute and a decision linked to the triggering event. Same-tick fixture latency is 0 simulated ms. The separate live wall latency is measured from hazard handling to committed revision.
4. After another 20000 simulated ms (total 30000), apply 100 L delivery exactly once. The projected score can change before actual delivery. The two values have separate labels in the dashboard.
5. **Optional demo extension:** after 30000, add demand for 60 `medical_kits` to C02. S02 offers 60 at 100000 paise each, so O02 totals 6000000 paise (₹60,000) and V02 must wait for manual approval. Advance time before approval and prove no pickup, movement or delivery. Select Approve once, observe `OrderApproved` before `OrderPlaced`, then deliver Q→D in 15000 simulated ms. Repeat the approval to show no duplicate. Separately restart from pending and exercise Reject. Approval extension results are separate from the base S2 golden metrics.

### Boundary variants

- S2 with both bridge and bypass blocked at 10000 holds O01 at J with cargo intact and no ETA. A later road-clear event re-enables evaluation. A truck already on a newly blocked edge must be held at its exact offset and must not traverse further on that edge while it is blocked. This synthetic simulator does not model reversing or rescue.
- S2 with equal-cost open parallel edges chooses the lowest stable keyed edge among exact ties. When key 0 is blocked, even a cheaper key 0 can never return as a route or visualization.
- For approval tests, use 5000000 and 5000001 paise as exact boundary values. Never depend on the UI locale or display rounding to make the decision.
- For real-map demo binding, use a scenario-specific graph manifest with the selected directed closure key, usable bypass keys, fixture start geometry, and expected durations. Validate the graph and record results before using the demo script.

## How to use the scenarios

Use the offline simulation mode for deterministic fixture execution and for an interactive, network-free rerun. Immutable replay consumes a previously captured log and disables event injection. Record both live modes from clean S2 resets for demo evidence, plus network-free golden replays for all five scenarios. Store traces and measurements as specified in [data contracts](04_DATA_CONTRACTS.md).
