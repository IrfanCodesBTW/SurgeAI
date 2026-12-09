# Dashboard interface

The coordinator sees the road network, deliveries, live decisions, and approvals together. The key demonstration is a visible truck reroute after the operator floods a bridge. Follow [API routes](05_API_SPEC.md), [scenario fixtures](06_SCENARIOS.md), and [metric definitions](09_METRICS.md).

## Desktop layout

The map and scorecard are available at both 1440×900 and 1280×720. The header stays visible, the map fits its region, and the right panel scrolls within the dashboard. Keep the primary flood and approval actions visible or within the first viewport of their panel. Support zoom and browser resize without losing the selected entity.

```text
+----------------------------------------------------------------------------+
| ReliefSwarm      Scenario [S2 Flood the bridge v]  Mode [DeepSeek v] [Start]|
| [Play] [Pause] [Reset] [1× 5× 20×]  00:10 simulated   Connected · DeepSeek  |
+------------------------------------------------------+---------------------+
|                                                      | Decision feed       |
| MAP  Relay bridge open/bypassed                      | Route · DeepSeek    |
|                                                      | Truck V01 rerouted  |
| Depot ---- Junction === Camp 1                       | [Why?]              |
|               \ ======== /                            |                    |
|                                                      | Pending approval   |
| [Road picker v] [Flood this road]                     | O02 · ₹60,000       |
| Legend · Attribution                                 | [Approve] [Reject]  |
+------------------------------------------------------+---------------------+
| Projected demand covered    Unmet demand     Remaining ETA  Hazard reroutes|
| 0% → 100%                     …                Infeasible → …  …           |
+----------------------------------------------------------------------------+
| Weather and roads are real data. Suppliers, vehicles and camps are simulated.|
+----------------------------------------------------------------------------+
```

Labels above illustrate placement. Scorecard distinguishes the baseline status from numerical coverage and uses the [metrics contract](09_METRICS.md).

## Components and behaviors

| Component | Data and behavior |
| --- | --- |
| Scenario bar | Lists S1–S5 with human labels and all available mode choices. DeepSeek means live Command Code and Gemini means live direct Google API. Offline simulation keeps interaction active with fixture data and scripted or rule-based reasoning. Recorded replay plays a recorded log and disables injection and approval actions. Starting or resetting a run clears old selections and fetches a fresh snapshot. Show the live provider and connection status separately. In the S2 manual demonstration, pause at the junction before entering the bridge. |
| Clock controls | Show simulation time, play/pause, speed 1×/5×/20×, and reset. Values come from accepted state and never advance ahead of the authoritative clock. Disable invalid transitions while a command is pending. Preserve keyboard focus after updating. |
| Map | Render a local, attributed vector road layer and local route geometries. Separate layers show camps, suppliers, vehicle positions, hazard polygons, blocked edges, and plan routes. Auto-fit once for a new run and retain user zoom for live updates. Directional vehicle markers interpolate only between authoritative valid points. Snap to the current position when a route changes. |
| Select and flood | Clicking a road selects its directed edge key and highlights it. Parallel roads remain separately selectable. Offer a labeled keyboard-accessible road picker ordered by road name and edge key. A second explicit **Flood this road** click shows the selected edge, sends its key once, and reports the new status. Keep the vehicle in view and never animate it across the invalidated road. |
| Decision feed | Show agent, concise action, simulation time, source, and an expandable **Why?** with rationale, outcome, and considered alternatives. Display DeepSeek or Gemini only when source is `llm` and the provider matches. Render `fallback` as **Fallback**, `rule` as **Rule**. A replay banner identifies recorded content even when the original decision came from a live model. Prefer order or vehicle links that focus its map location. |
| Orders and approval | Show order, camp, supplier, items, quantity, estimated cost, and state. After the S2 water delivery, the scenario controls expose **Add medical demand** for the seeded approval extension. Disable it after acceptance in the current run. Display paise values as scoped INR with `Intl.NumberFormat` for `en-IN`. Show actions only for pending orders during interactive runs. Confirm selection before sending if the operator chooses Reject. When an order becomes infeasible or another transition wins, show the API message and refresh state. |
| Scorecard | Show fulfillment and unmet demand, priority-weighted fulfillment, ETA, hazard reroutes, and replan time in compact cards. Provide orders and AI call counters in a details view. Compare previous and proposed plans against the same hazard and demand snapshot. Give an infeasible baseline an **Infeasible** label and no ETA. Show projected improvement in separately labeled units and keep observed delivered quantity tied to actual arrivals. |
| Data provenance | Show forecast source, age, and live or cached status in a compact map detail panel. Separate simulation-triggered road closures from weather-derived risk. Display the briefing disclosure plus **Demonstrated hazards are simulated** and visible OpenStreetMap attribution. |
| Connection and notifications | Display reconnecting or offline notices in one shared banner. Dim stale data and disable commands during recovery. Preserve already rendered data while fetching a snapshot. Announce important changes such as **Bridge blocked**, **Truck rerouted**, and **Approval required** without reading every position update. |

## API wiring

| UI call site | API endpoint |
| --- | --- |
| Initial load, reset, reconnect, or conflict recovery | `GET /state` |
| Active scenario subscription | `GET /stream` |
| Decision history and catch-up | `GET /decisions` |
| Scorecard load and refresh | `GET /metrics` |
| Start selected scenario and runtime mode | `POST /scenarios/{name}/start` |
| Clock controls | `POST /sim/play`, `POST /sim/pause`, `POST /sim/speed`, `POST /sim/reset` |
| Flood selected road | `POST /events/flood-road` |
| Scripted interactive controls where the fixture calls for them | `POST /events/supplier-stockout`, `POST /events/vehicle-breakdown`, `POST /events/new-demand` |
| Order review | `POST /orders/{id}/approve`, `POST /orders/{id}/reject` |

SSE sequence IDs suppress duplicate updates. Fetch a fresh snapshot on `snapshot_required`, then reopen the stream. Treat pending requests as uncommitted until the response or matching event arrives. Reuse an idempotency key only for the same action and payload.

## States

| State | Behavior |
| --- | --- |
| Loading | Use a compact progress status and stable placeholder surfaces. Disable first-run actions until API readiness is known. |
| Empty | Keep the map fallback visible. Show an action in the scenario bar and context-specific text such as **No approvals pending** or **Start a scenario to see decisions**. |
| Live | Display the selected provider, current connection and weather status, and active run. Show real model attribution on its matching feed item. |
| Offline simulation | Keep controls usable. Identify local weather, maps, and reasoning. Show fallback or rule labels without claiming a live model response. |
| Replay | Label **Recorded replay** visibly. Keep playback controls and show recorded metrics and decisions. Disable incident injection and order decisions. |
| Temporarily disconnected | Keep previous state visible with **Reconnecting**. Disable actions until the active run is current. |
| Error | Show a short diagnosis and relevant retry or mode selection. A map layer error leaves the road picker and feed usable. A missing live key lets the operator switch mode, with the failed mode labeled unavailable. |

## Visual system and accessibility

Use a near-black page (`#0B1017`), elevated surfaces (`#121B27`), primary text (`#E7EEF6`), secondary text (`#AEBFD0`), and cyan accent (`#65E4F8`). Use locally bundled or system fonts, with a variable sans for labels and a monospace for identifiers and timestamps. Use tabular numerals. Check contrast for each visible token pairing before release.

| Map state | Color direction | Shape, pattern, or label |
| --- | --- | --- |
| Open | Muted gray-blue | Thin solid line |
| Caution | Amber | Dotted boundary and warning icon |
| High risk | Orange | Hatched fill and warning label |
| Blocked | Red | Cross-hatch, closure bars, and **Blocked** label |
| New route | Cyan | Solid line and chevrons |
| Superseded route | Gray | Dashed line and **Previous** label |

Animate only meaningful state changes. Fade the superseded route and draw in the new route within 180–250 ms. Pulse new hazard outlines once. With reduced motion, switch states instantly and retain prominent text and line labels.

Tab order follows header, map and road picker, decision feed, approval panel, and scorecard. Enter or Space activates the focused button and Escape cancels a pending road selection. Arrow keys pan a focused map and operate a native picker. Provide a map skip link, visible focus, semantic regions, a list alternative for route and vehicle information, and a polite live region for important state changes.

## Evidence and checks

- Road topology and base-map tiles are separate inputs. Bundle an attributable vector layer and test with the network disabled. [OSM attribution](https://www.openstreetmap.org/copyright) · [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/)
- A projected metric and a completed delivery can disagree because the truck is still moving. Show distinct labels and verify at the two S2 milestones in [scenarios](06_SCENARIOS.md).
- The source brief includes visual Reject with no matching minimum API route. The [API spec](05_API_SPEC.md) adds the missing transition and the UI exposes it with a pending-state check.
- The [demo script](12_DEMO_SCRIPT.md) and [test plan](08_TEST_PLAN.md) verify provider labeling, route replacement, focus, approval, replay, and 1280×720 operation.
