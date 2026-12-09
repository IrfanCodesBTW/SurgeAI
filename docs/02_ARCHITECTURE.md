# System architecture

ReliefSwarm runs as one local FastAPI process with a separate Vite dashboard. The backend keeps an authoritative state in SQLite and projects committed events into a server-sent event stream. The browser sends explicit commands, uses a state snapshot at startup, and catches up on events.

## Components

```mermaid
flowchart LR
  UI[React and Leaflet dashboard] -->|REST commands| API[FastAPI]
  API -->|snapshot and SSE| UI
  API --> CMD[Command handlers]
  CMD --> DB[(SQLite state and event journal)]
  DB --> BUS[Typed event bus]
  BUS --> AG[Five ADK agents]
  AG --> TOOLS[Routing, capacity, inventory and scoring tools]
  AG --> LLM[Model adapter]
  LLM --> D[Command Code and DeepSeek]
  LLM --> G[Direct Gemini API]
  LLM --> F[Deterministic fallback]
  TOOLS --> CMD
  CLK[Simulation clock] --> CMD
  FILES[Graph, weather, seed and replay files] --> CMD
```

## Data path

```mermaid
flowchart TD
  W[Weather observation or fixture] --> H[Hazard context]
  I[Explicit closure command] --> E[Directed edge closure]
  H --> R[Route checks]
  E --> R
  T[Vehicle task and location] --> R
  S[Stock, demand and capacity] --> P[Feasible plan]
  R --> P
  P --> O[Order and approval state]
  O --> J[Committed event journal]
  J --> V[Dashboard and replay export]
```

The journal is the durable outbox. A domain transaction writes state changes and their events together. Dispatch reads persisted events in sequence and uses per-agent consumption keys to avoid duplicate effects. The UI resumes from the last committed sequence. A single writer serializes mutating units of work, including simulation ticks. Agent/provider calls run outside SQLite write transactions. Before applying a candidate plan, recheck its revisions, current edge passability, remaining stock, vehicle capacity and order status.

### State ownership

- Hazard projects observed weather and explicit closures. Fleet manages simulated position and breakdown. Supplier manages queries, quotes, and reservations. Route computes viable paths against a graph revision. Dispatcher coordinates plans and creates orders.
- Agent actions publish typed events and use domain commands for writes. The Dispatcher never makes a sibling agent call directly.
- The graph snapshot has stable keyed directed edges. A route retains that sequence for validation, movement, estimates, and rendering.
- An LLM proposes bounded judgment or a concise decision explanation. The runtime validates the response, retries once for retryable failure, then applies a deterministic fallback. The agent records provenance. Any domain write is checked against the latest state.
- The backend runner advances the simulation in integer 1000 ms ticks. A pending hard invalidation holds affected movement at its current simulated time. Model requests use the bounded wall-clock budget documented in [assumptions](00_ASSUMPTIONS.md). Record wall latency separately for live diagnostics.

## Flood reroute sequence

```mermaid
sequenceDiagram
  actor C as Coordinator
  participant A as API and journal
  participant H as Hazard
  participant R as Route
  participant D as Dispatcher
  participant F as Fleet
  C->>A: POST flood-road with run and directed edge
  A-->>H: FloodRoadRequested
  H-->>A: RoadBlocked with revised graph
  A-->>F: Freeze affected movement
  A-->>R: RoadBlocked
  R-->>A: RouteInvalidated
  A-->>D: RouteInvalidated
  D-->>A: RouteRequested
  A-->>R: RouteRequested
  R-->>A: RoutePlanned or no feasible route
  A-->>D: Candidate result
  D-->>A: PlanRevised or DeliveryHeld
  A-->>F: Resume on committed viable route if present
  A-->>C: SSE decision, route and scorecard updates
```

An old route without a valid detour remains held. An already loaded truck keeps its cargo assigned until the Dispatcher records an explicit transfer or cancellation. The before/after comparison freezes the same post-flood graph and demand.

## Runtime profiles

| Profile | Model and inputs | Behavior |
| --- | --- | --- |
| `live_groq` | Groq `openai/gpt-oss-20b` primary, Command Code DeepSeek secondary. Local graph and live or cached weather. | Primary interactive live demo. Every decision records the provider that answered or a labeled fallback. |
| `live_deepseek` | Command Code DeepSeek V4.1 Flash through ADK/LiteLLM. | Secondary/comparison live run. |
| `live_gemini` | ADK with direct Gemini API. Same seeded inputs. | Reset and repeat the bridge scenario for judging. |
| `offline_sim` | Deterministic rules and fixture weather. Local map and graph. | Interactive commands and new decisions work with zero external calls. |
| `replay` | Versioned JSONL and local display assets. | Plays a recorded timeline. Commands that would change scenario state return a conflict. |

## Failure handling

| Failure | Behavior |
| --- | --- |
| Provider error or invalid response | A bounded retry and deterministic result. Decisions are marked fallback. Provider call latency cannot unlock a route. |
| Missing live weather | Load timestamped cached inputs and expose stale or unavailable state. |
| Hazard disconnects the route | Hold at the last committed position and explain that no route exists. |
| Stale plan or duplicate command | Compare revisions and command fingerprints, discard stale proposals, and reuse a matching command receipt. |
| SSE reconnect gap | Request a fresh state snapshot and resume at its cursor. |
| Venue has no network | Run offline simulation or the committed recording with a local map. |

## Source review and implementation checks

Google ADK's [LiteLLM integration](https://adk.dev/agents/models/litellm/) is the planned adapter for the third-party endpoint. A successful call to each live model must be demonstrated after `GO` before the model path is treated as verified. See the [API requirements](../ReliefSwarm%20Research%20and%20API%20Requirements.md) for the API endpoints and OSM offline constraints.

`backend/app` separates API, DB, bus, domain tools, simulation, agents, LLM adapter and runtime. `frontend/src` separates views, hooks, utilities and styles. `data` contains versioned graph, weather, seed and replay inputs. The [data contracts](04_DATA_CONTRACTS.md) define state and journal records. The [test plan](08_TEST_PLAN.md) checks routing invariants, duplicate processing, provider fallback and offline operation.
