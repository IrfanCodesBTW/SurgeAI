# ReliefSwarm build brief

ReliefSwarm is a college demo for coordinating flood relief in a small area near Hyderabad. Its central demo starts with a truck making a delivery. When the presenter floods a road, five agents coordinate a route change, explain their decisions, and update the scorecard.

## In scope

- Use the supplied master prompt as the project specification. It calls for OpenStreetMap roads, live or cached weather, and simulated hazards, suppliers, camps, and vehicles. Label data sources and simulated events in the dashboard.
- Build a Python and FastAPI backend and a React dashboard. Hazard, Fleet, Supplier, Route, and Dispatcher agents exchange typed events. Code enforces road closures, vehicle capacity, and stock limits. Groq is the primary live explanation provider; Command Code DeepSeek V4.1 Flash is the automatic secondary, with a deterministic fallback.
- Build the primary live flood scenario around Groq GPT-OSS 20B and verify Command Code DeepSeek as the secondary path. Keep Google ADK for the Command Code and direct Gemini paths. Demonstrate the reroute, decision feed, scorecard, and manual approval for an order above the threshold. Cover the other four supplied scenarios and package the demo with offline support.

## Research and spec review

Use primary research, official documentation, and open-source examples to challenge the master prompt before writing the specs. The [research and API requirements](ReliefSwarm%20Research%20and%20API%20Requirements.md) records the starting evidence and minimum credentials.

Each spec records the claim it checked, the evidence, the resulting decision, and a test or demo that can verify it. Review related specs against each other as they are drafted. Fix contradictions in the canonical source and record the resolution in the Phase 0.5 consistency report.

## Build sequence

1. **Phase 0 and 0.5** — After planning is accepted and the user asks to proceed, create the specifications and skeleton from the master prompt. Cross-check every spec against the evidence and adjacent contracts. Audit names, units, states, assumptions, and coverage across scenarios, APIs, tests, metrics, and demo steps. Present the checkpoint and wait for `GO`.
2. **Phases 1–4, core and agents** — Immediately after `GO`, verify that a schema-validated result returns through Groq first, Command Code DeepSeek second, and the direct Gemini API separately. Record the model and runtime versions, latency, and observed result before building on that path. Then establish cached data, shared contracts, deterministic routing and reservations, and the simulator. Run the hero scenario without the UI, then connect the five agents and verify all five scenarios.
3. **Phases 5–7, dashboard and demo** — Expose state and decisions through FastAPI and SSE. Wire the map, flood control, approvals, and scorecard to the same event stream. Verify the scorecard against a hand-calculated scenario.
4. **Phases 8–9, release** — Check failover, reconnect, offline operation, and the clean-clone quickstart. Rehearse the full flood scenario in both live model modes. Record a separate offline replay for recovery and finish the submission. Each build phase includes check output, a phase report, and a Git commit.

## Agent ownership

- **Codex GPT-6.2 Sol, Medium reasoning** leads the build and uses the same model and reasoning level for Codex subagents. Codex owns shared contracts, routing and inventory invariants, orchestration, integration, and final verification. Assign Codex subagents independent modules once their interfaces are defined.
- **OpenCode with DeepSeek V4.1 Flash** handles small, bounded tasks such as scenario fixtures, UI leaf components, and independent spec checks. OpenCode connects to the Command Code Provider API and selects `deepseek/deepseek-v4.1-flash`. Verify that the configured account can access this model before the first handoff.
- **Proposed handoff** — Give each worker a separate checkout, a file list, the relevant contract, an acceptance check, and a required patch with check output. Codex reviews the diff, runs integration checks, and merges in dependency order.

## Demo acceptance

A road closure replaces an affected route with a valid one or puts the delivery on hold when no valid route exists. The UI shows the event, route state, explanation, and LLM or fallback source. Approval and stock reservations remain correct across retries. The primary live run must produce a real Groq response and show which agent used it in the decision feed; a Command Code DeepSeek response is acceptable only when labeled as the automatic secondary. Verify this during the flood scenario alongside the actual route change and approval flow. Rehearse a separate network-off recovery at 1280×720 and label fallback decisions and playback in the UI.

## Phase 0 details to specify

- Document the ADK adapter and both model configurations, how to check venue connectivity and access before judging, and what evidence a live model call leaves in the decision feed.
- Specify how interactive offline execution differs from replaying a recorded event log, how the map renders offline, and how before and after metrics are compared.

## Live demo modes

Use the same dashboard, seeded flood scenario, ADK agent workflow, and deterministic route engine in both modes. Select one model before starting each run and reset the scenario when switching modes.

- **Primary run** — Use Groq with `openai/gpt-oss-20b`. Groq explanations are attempted first; Command Code DeepSeek V4.1 Flash is the automatic secondary if Groq fails. Flood the bridge, watch the truck reroute, and show the live provider actually used.
- **Gemini run for judging** — Select the direct Gemini API and repeat the flood event. Show a live Gemini response from the ADK agent in the decision feed, tied to the same verified route change.

Label offline replay and fallback separately in the feed. Both live modes pass only when the configured model returns a real response.
