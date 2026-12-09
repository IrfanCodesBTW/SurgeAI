# Course submission

This is the Phase 0 submission skeleton. At Phase 9, replace each evidence request with output from the delivered project, test commands actually run, and current launch instructions.

## Project summary

ReliefSwarm is a browser-based emergency logistics demonstrator. In a simulated flood around the Musi corridor, it monitors weather and vehicles, sources supplies for camps, validates candidate routes on real road topology, and replans after a closure. Its decision feed shows how the agents collaborated, and high-value orders require a human decision before dispatch.

## Challenge coverage

| Challenge requirement | Planned demonstration | Phase 9 evidence |
| --- | --- | --- |
| Distribute essential supplies | A truck delivers water in S2 and an order for medical kits is offered after delivery. | Record accepted quantity, completed delivery, and scorecard result. |
| Monitor conditions and vehicle locations | The dashboard shows weather source and age, the simulated bridge incident, and vehicle movement. | Capture both source labels and the truck moving on the alternate route. |
| Find available supplies from regional suppliers | S2 shows stock and allocation. S3 demonstrates deterministic resourcing after stockout. | Cite the relevant scenario assertions and inventory projection. |
| Determine safe routes around affected areas | The route excludes the selected blocked edge and the truck uses the alternate road. A no-path case places the order on hold. | Record keyed-edge assertions and the S2 reroute capture. |
| Coordinate delivery through specialized agents | Hazard, Fleet, Supplier, Route, and Dispatcher exchange typed events and issue tracked decisions. Both live modes expose their provider in the feed. | Attach event evidence from both live rehearsals and a validated approval transition. |
| Show actionable decisions and recovery | The interface exposes why a route changed, the measured plan outcome, manual approval, offline simulation, and recorded replay. | Attach observer checks for live reasoning, scorecard, and network-off recovery. |

## Architecture and stack

FastAPI accepts dashboard operations and exposes snapshots and server-sent events. A Python simulation and typed event bus coordinate five role agents. Groq with `openai/gpt-oss-20b` is the primary live inference mode; Command Code DeepSeek V4.1 Flash is the automatic secondary; the course judging path uses direct Gemini through ADK. Routing and capacity decisions use local deterministic checks over an OpenStreetMap road graph processed by OSMnx and NetworkX. The React, TypeScript, Tailwind, and Leaflet dashboard renders local vectors. SQLite persists run state and the event outbox, and JSONL archives support replay.

Attach the final architecture diagram, dependency versions, provider identifiers, and a link to [architecture](02_ARCHITECTURE.md). The development work uses Codex for core work and OpenCode for bounded tasks through Command Code. These coding tools are separate from the running platform.

## How to run

At Phase 9, copy the verified clean-clone commands from the README. Include interpreter and package manager versions, setup instructions, local dashboard address, and the commands for tests and replay. Describe how to select **Live DeepSeek**, **Live Gemini**, and offline modes. Point to environment variable names in `.env.example` and keep credential values out of this document.

The final run instructions should confirm which local assets come with the checkout and which setup steps may require a network connection. Test offline replay only after accepting the local dependency and asset setup.

## Limitations and future work

Camp demand, suppliers, the fleet, hazards, and dispatch are simulated. Actual road topology and forecast data can aid the demonstration. The safety rules enforce modeled closures and hard constraints, while verified real-world incident feeds, dispatch, payments, mobile clients, and organization authentication remain outside MVP scope. Possible later work includes ingesting official incident sources and extending the simulation to more regions.

## Evidence checklist

- [ ] Link the tested commit and clean-clone quickstart.
- [ ] Verify graph attribution and the simulated-data disclosure.
- [ ] Attach the architecture diagram and a three-minute demo capture.
- [ ] Attach actual S1–S5 and mode-specific acceptance results.
- [ ] Show live model evidence from one DeepSeek and one Gemini run.
- [ ] Record the offline recovery and approval gate in a demo or screenshot.

## Evidence and checks

The [challenge traceability](01_PRD.md) supplies the requirements. The [demo script](12_DEMO_SCRIPT.md) supplies the judge sequence. The [source research](../ReliefSwarm%20Research%20and%20API%20Requirements.md) explains why forecast observations are presented separately from simulated closures. Use the [build plan](10_BUILD_PLAN.md) and [test plan](08_TEST_PLAN.md) when filling each evidence request.
