# Dashboard interface

The coordinator sees the road network, deliveries, live decisions, and approvals together. The key demonstration is a visible truck reroute after the operator floods a bridge. Follow [API routes](05_API_SPEC.md), [scenario fixtures](06_SCENARIOS.md), and [metric definitions](09_METRICS.md).

## Desktop layout

The map and scorecard are available at both 1440×900 and 1280×720. The header stays visible, the map fits its region, and the right panel scrolls within the dashboard. Keep the primary flood and approval actions visible or within the first viewport of their panel. Support zoom and browser resize without losing the selected entity.

```text
+----------------------------------------------------------------------------+
| Surge AI      Scenario [S2 Flood the bridge v]  Mode [DeepSeek v] [Start]|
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

The dashboard is a full-bleed, locally bundled vector map with floating white cards. There are no fixed sidebars or opaque bars: the map is the page, and every control sits on it as a rounded, softly shadowed panel.

### Design tokens

| Token | Value | Use |
| --- | --- | --- |
| `--page` | `#EDF2F3` | Page backdrop |
| `--map-base` | `#E9F1EE` | Light map base |
| `--card` | `rgba(255,255,255,0.92)` + `blur(12px)` | Floating cards |
| `--ink` | `#0F1A2E` | Active tabs, count bubbles, play button |
| `--text` | `#16233A` | Primary text |
| `--muted` / `--muted-2` | `#536577` / `#5F7182` | Secondary and tertiary text |
| `--orange` / `--orange-ink` | `#FF6B35` / `#B83A12` | Brand, CTA, selected entity, new route, links on white |
| `--green` / `--green-fill` | `#137A4B` / `#22B573` | Healthy / served |
| `--amber` / `--amber-fill` | `#8A5A00` / `#F5A623` | Caution / held |
| `--red` / `--red-fill` | `#B42318` / `#EF4444` | Critical / blocked |
| `--blue` / `--blue-fill` | `#1D4ED8` / `#3B82F6` | Info / idle / recorded |
| Card radius / shadow | `22px` / `0 8px 32px rgba(15,23,42,.08)` | Floating panel treatment |

Fonts are bundled locally: Plus Jakarta Sans (variable, 400–800) for UI text and JetBrains Mono (variable, 400–700) for identifiers, timestamps and numerals. Numerals use `font-variant-numeric: tabular-nums`. Section labels are 10.5px, 700 weight, uppercase, 0.13em tracking. KPI values are 23–26px, 800 weight.

### Contrast checks (WCAG AA, normal text)

| Foreground / background | Ratio | Result |
| --- | --- | --- |
| `#16233A` on `#FFFFFF` | 15.72:1 | Pass |
| `#536577` on `#FFFFFF` | 6.01:1 | Pass |
| `#5F7182` on `#FFFFFF` | 5.03:1 | Pass |
| `#B83A12` on `#FFFFFF` | 5.75:1 | Pass |
| `#0F1A2E` on `#FF6B35` | 6.13:1 | Pass (primary CTA uses navy text on orange) |
| `#137A4B` on `#FFFFFF` | 5.37:1 | Pass |
| `#8A5A00` on `#FFFFFF` | 5.93:1 | Pass |
| `#B42318` on `#FFFFFF` | 6.57:1 | Pass |
| `#1D4ED8` on `#FFFFFF` | 6.70:1 | Pass |
| `#FFFFFF` on `#0F1A2E` | 17.39:1 | Pass |
| `#062B1C` on `#22B573` | 5.78:1 | Pass (camp marker) |
| `#2A0A0A` on `#EF4444` | 4.87:1 | Pass (broken marker) |

A browser axe run on the final build reported no serious or critical violations. Status is never colour-only: every state also carries a text label, a line pattern, and/or an icon.

| Map state | Color direction | Shape, pattern, or label |
| --- | --- | --- |
| Open | White with pale casing | Thin solid line |
| Caution | Amber | Dotted line and warning label |
| High risk | Amber | Dashed line and **High risk** label |
| Blocked | Red | Dashed closure line, **Blocked** tag, and a hazard outline |
| New route | Orange | Thick solid line with chevrons |
| Superseded route | Gray | Dashed line and **Previous** label |

The canvas renderer does not support a cross-hatch fill; hazard areas therefore use a dashed outline, a low-opacity fill, a **Blocked** tag and a pulsing centroid marker. This is a documented rendering deviation, not a data difference. Water and park polygons are not in the bundled `roads.geojson` (roads only), so the map uses a pale, decorative block/gradient base rather than inventing geography.

Animate only meaningful state changes. Fade the superseded route and draw in the new route within 220 ms. Pulse a new hazard once. With reduced motion, switch states instantly and retain prominent text and line labels.

### Layout

At 1280×720 and 1440×900 the shell is a three-column overlay grid: left rail (Relief now + camp coverage), full-bleed map, right rail (entity, decisions, approvals, scorecard), with a centred bottom dock and legend. A compact toggle shrinks the left and right panels and the dock to leave the map visible. The entity card, approvals and scorecard keep their primary actions in the first viewport; the decision feed scrolls inside its card. Panel geometry is asserted in tests and verified with real screenshots.

Tab order follows header, map and road picker, decision feed, approval panel, and scorecard. Enter or Space activates the focused button and Escape cancels a pending road selection. Arrow keys pan a focused map and operate a native picker. Provide a map skip link, visible focus, semantic regions, a list alternative for route and vehicle information, and a polite live region for important state changes.

## Evidence and checks

- Road topology and base-map tiles are separate inputs. Bundle an attributable vector layer and test with the network disabled. [OSM attribution](https://www.openstreetmap.org/copyright) · [OSM tile policy](https://operations.osmfoundation.org/policies/tiles/)
- A projected metric and a completed delivery can disagree because the truck is still moving. Show distinct labels and verify at the two S2 milestones in [scenarios](06_SCENARIOS.md).
- The source brief includes visual Reject with no matching minimum API route. The [API spec](05_API_SPEC.md) adds the missing transition and the UI exposes it with a pending-state check.
- The [demo script](12_DEMO_SCRIPT.md) and [test plan](08_TEST_PLAN.md) verify provider labeling, route replacement, focus, approval, replay, and 1280×720 operation.
