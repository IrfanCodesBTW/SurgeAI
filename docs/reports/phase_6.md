# Phase 6 verification

The operations dashboard is implemented and connected to the real FastAPI service. The primary hero run was exercised through the browser at the required 1280×720 viewport.

## Implemented

- Scenario/mode bar with Groq primary, DeepSeek secondary, Gemini judging, offline simulation, and validated replay.
- Leaflet map using only `GET /map/roads`; local vector geometry, OSM attribution, keyed road selection, blocked edges, new/previous route styling, vehicles, camps, suppliers, and hazard labels.
- Play/pause/reset and 1×/5×/20× controls bound to the authoritative snapshot.
- Searchable road combobox and explicit **Flood this road** action with receipt/error feedback.
- Decision feed with agent, time, source badge, expandable **Why?**, and exact provenance:
  - `llm + groq` → Groq
  - `llm + command_code` → DeepSeek
  - `llm + gemini` → Gemini
  - `fallback` → Fallback
  - `rule` → Rule
- Approval panel with pending-only actions, reject confirmation, and the S2 **Add medical demand** extension.
- Scorecard with current/comparison values, INR formatting, null/Infeasible ETA, counters, and separated sim/wall latency.
- Loading, empty, connected, offline, replay, reconnecting, and error states; replay disables mutations and labels recorded content.
- Responsive 1280×720 and 1440×900 layouts, skip links, focus styling, semantic regions, non-colour map labels, and reduced-motion handling.

## Verification

```text
npm ci                     102 packages, 0 vulnerabilities
npm run check              10 files, 64 tests passed
npm run build              TypeScript and Vite production build passed
Playwright 1280×720        scrollWidth = innerWidth = 1280; scrollHeight = innerHeight = 720
Lighthouse                 Accessibility 100, Best Practices 100, SEO 100
```

Real S2 browser acceptance:

- Mode `live_groq`; real Groq model `qwen/qwen3.8-27b`.
- Four post-flood live decisions, all provider `groq`, zero deterministic fallbacks.
- Four directed closure edges; previous 36-edge route invalidated; active 68-edge detour.
- Bound detour ETA 209,936 ms; comparison 0% → 100%, +100 pp, objective 0.020994.
- Approval extension produced a ₹60,000 pending order, then displayed it as placed after explicit approval.
- The earlier Command Code run exercised the automatic secondary path with zero fallback labels.

Screenshots and machine-readable evidence:

- `docs/screenshots/dashboard-1280x720-empty.png`
- `docs/screenshots/s2-groq-reroute-1280x720.png`
- `docs/screenshots/s2-groq-verification.json`
- `docs/screenshots/s2-gemini-reroute-1280x720.png`
- `docs/screenshots/s2-gemini-verification.json`

## Known gaps

- Replay validates the committed transcript but executes the same deterministic scenario to reproduce its stream; it is safe and read-only, but it is not yet a byte-for-byte event replayer. This limitation must remain visible in the submission until replaced.
- The browser logs one unrelated 404 for an automatic endpoint probe; the missing favicon was added locally after the run.
- Gemini was verified in a separate 1280×720 browser run with four provider-attributed decisions, zero fallbacks, and no console errors.
