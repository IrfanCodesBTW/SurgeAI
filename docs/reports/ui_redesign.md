# UI redesign: floating-panel operations dashboard

## Scope

Re-skinned and re-laid-out `frontend/src` to the Rovr-style floating-card language without changing reducer logic, API wiring, SSE behaviour, idempotency, permissions, provenance rules or domain contracts. The product name follows the repository rebrand: **Surge AI** (formerly ReliefSwarm).

## What changed

- Full-bleed map shell. The Leaflet canvas fills the viewport; every other surface is a translucent white card with a 22px radius, hairline border and layered soft shadow.
- Layout: three-column overlay at 1280×720 and 1440×900 — left "Relief now" rail with KPI tiles, camp-coverage bars and alert strip; right rail with context-aware entity card, decision feed, approvals and a compact scorecard; centred bottom dock; legend bottom-left; disclosure footer.
- Header: brand tile with local "RS" mark, "Hyderabad · Flood response" region pill, search across camps/trucks/roads, S1–S5 scenario and mode selectors, Start, and a compact-panels toggle.
- Top-right: Live · Risk · Routes segmented tabs, connection/provider chip, weather provenance line, and a "Sources" popover containing forecast source, provider readiness, run counters and item-level metrics.
- Context-aware entity card: selected road (status, edge, route ETA, simulated-closure note, Flood/Clear), selected truck (status, route ETA, route distance, cargo ring, last-six-decisions bars), selected camp (fulfilment ring and item progress).
- Bottom dock: circular play/pause, reset, 1×/5×/20× pills, per-simulated-minute decision sparkline, and a large tabular simulation clock.
- Map: light base with a pale block/gradient treatment, white roads with a pale casing, orange active reroute with chevrons, red dashed closures and **Blocked** tags, amber risk/caution, gray previous routes, green camps, dashed amber suppliers, circular status markers with white rings, navy truck clusters at low zoom, dark pill tooltips, selected-entity pulsing halo and a one-shot hazard pulse.
- Auto-fit now frames the scenario entities (camps, suppliers, trucks, route) rather than the entire 47,401-edge graph. Clicking a cluster zooms in. The road picker remains the keyboard-accessible equivalent.
- Scorecard: five compact KPI tiles plus a Details popover with order and AI-call counters.
- Fonts bundled locally (`Plus Jakarta Sans` and `JetBrains Mono`, variable woff2) with no CDN dependency.
- Compact mode shrinks both rails and the dock and hides secondary lists to expose the map.

## Design deviations (and why)

| Reference element | Deviation | Reason |
| --- | --- | --- |
| Pale river and green parks | Not reproduced as data; subtle block/gradient base only | The bundled `data/graph/roads.geojson` contains only road `LineString` features, so drawing water or parks would invent geography |
| Cross-hatched hazard fill | Dashed outline, low-opacity fill, **Blocked** tag, one-shot centroid pulse | Leaflet canvas cannot render a hatch pattern without a custom renderer |
| White text on orange CTA | Navy text on orange | White on `#FF6B35` is 2.9:1 and fails WCAG AA; navy is 6.13:1 |
| Full entity ring gauge + mini chart | Same, but compact | Fits the 1280×720 right rail without hiding approvals |
| Destination/route controls on map | Road picker in a floating control card above the dock | Keeps the picker's existing keyboard and combobox contract |

## Verification

- `make check` (Ruff, mypy, 43 backend tests, 64 frontend tests, production build, data validation) — passing.
- Browser axe (axe-core 4.11.0, WCAG 2.0/2.1 A/AA) on the final production build at 1280×720 — **0 violations** (`ui-axe.json`).
- No page overflow and no card-to-card overlap at 1280×720 and 1440×900; asserted with real geometry in the browser and in tests.
- No browser console errors during the live, replay and empty captures.

### Screenshots

- [Live reroute, 1280×720](../screenshots/ui-live-1280x720.png) — four Gemini decisions, four blocked edges and the orange detour.
- [Live reroute, 1440×900](../screenshots/ui-live-1440x900.png)
- [Recorded replay, 1280×720](../screenshots/ui-replay-1280x720.png)
- [Empty state, 1280×720](../screenshots/ui-empty-1280x720.png)
- [API error state, 1280×720](../screenshots/ui-error-1280x720.png)
- [axe result](../reports/ui-axe.json)

## Still open

- Keyboard-only S2 walkthrough was not completed end to end; the road picker, skip links, focus order and Escape behaviour are unchanged and covered by existing tests.
- `prefers-reduced-motion` is honoured in CSS and the map animations, but no separate reduced-motion screenshot was captured.
- The Reconnecting banner shares the connection banner component; only the disconnected/error state was captured after the API was stopped.
- 20× frame pacing and the three-minute/ninety-second rehearsals are tracked in the Phase 8–9 report.

## Reproduction

```sh
make setup
make check
docker compose build && docker compose up -d
open http://127.0.0.1:8000
```

The UI has no CDN dependency and the map layer is local, so the dashboard loads with networking disabled once the same-origin service is running.
