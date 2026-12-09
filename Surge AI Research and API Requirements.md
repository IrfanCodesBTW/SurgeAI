# ReliefSwarm research and API requirements

Research checked on December 9, 2026. This planning note records what to reuse, what it changes in the master prompt, and what needs verification during the build.

## Findings that change the design

| Evidence | Proposed change | Where to verify it |
| --- | --- | --- |
| Flood depth can reduce vehicle speeds before a road becomes impassable. A precipitation forecast alone cannot establish road-level flood depth or passability in Hyderabad. [Pregnolato et al., 2017](https://research-information.bris.ac.uk/en/publications/the-impact-of-flooding-on-road-transport-a-depth-disruption-funct/) | Keep weather observations, simulated hazard severity, and road closure as separate fields. Show the source of a closure. Use scenario fixtures for the judged bridge closure. | Assumptions, hazard agent, data contracts, S2 scenario, map legend, and disclosure. |
| Humanitarian logistics research accounts for the impact of delayed access to supplies as well as transport costs. [Holguín-Veras et al., 2013](https://onlinelibrary.wiley.com/doi/10.1016/j.jom.2013.06.002) | Show unmet demand and delay by camp priority next to ETA. Label priority weights as demo assumptions. Compare routes under the same hazard and demand snapshot, with an infeasible old route clearly marked. | Metrics, dispatcher, scenarios, scorecard, and demo script. |
| OSMnx supports a directed multigraph saved as GraphML. NetworkX Dijkstra returns a node sequence that can hide which of two parallel road edges was used. [OSMnx reference](https://osmnx.readthedocs.io/en/stable/user-reference.html) · [NetworkX Dijkstra reference](https://networkx.org/documentation/stable/reference/algorithms/generated/networkx.algorithms.shortest_paths.weighted.dijkstra_path.html) | Reuse these libraries for graph loading and pathfinding. Carry the directed edge key through closure filtering, ETA calculation, replay, and map display. Hold a delivery when its destination is unreachable. | Routing contracts and tests for mixed open and blocked parallel edges, one-way travel, and no path. |
| OR-Tools provides capacity-constrained routing examples. [OR-Tools capacity guide](https://developers.google.com/optimization/routing/cvrp) | Use the examples to validate capacity cases. Start with the master prompt’s simple deterministic solver and adopt a larger solver only if the scenarios expose a need for it. | Assignment hand-worked example, capacity tests, and the build plan. |

## APIs and credentials

| Service | Use | What we need |
| --- | --- | --- |
| Command Code Provider API with DeepSeek V4.1 Flash | Primary live application inference and OpenCode development tasks. | Command Code Studio API key, base URL `https://api.commandcode.ai/provider/v1`, and model `deepseek/deepseek-v4.1-flash`. Check provider model access, usage limits, and venue connectivity. [Provider API](https://commandcode.ai/docs/provider) · [Model IDs](https://commandcode.ai/docs/reference/cli/models) |
| Google ADK and LiteLLM | Planned orchestration and compatibility adapter for third-party inference. | Verify the pinned ADK and LiteLLM versions with the Command Code endpoint and a real structured response after `GO`. [ADK LiteLLM integration](https://adk.dev/agents/models/litellm/) |
| Gemini through ADK | Second live model mode for the course demo. | Verify the selected Gemini model and account access. Use the project's AI Studio key as `GOOGLE_API_KEY`. [ADK Gemini setup](https://adk.dev/agents/models/google-gemini/) |
| Open-Meteo Forecast API | Live or cached precipitation and weather context for the study area. | No key for the public non-commercial tier. Record source, timestamp, and units in cached fixtures. [Forecast API](https://open-meteo.com/en/docs) · [Access tiers](https://open-meteo.com/en/pricing) |
| OpenStreetMap via OSMnx and Overpass | Fetch the study-area road network during setup. | Use a public Overpass endpoint for the bounded fetch. Save the graph and build an attributed local map layer from open road data. Routing runs locally. The public OSM tile service prohibits offline prefetch. [OSMnx reference](https://osmnx.readthedocs.io/en/stable/user-reference.html) · [OSM attribution](https://www.openstreetmap.org/copyright) · [Tile policy](https://operations.osmfoundation.org/policies/tiles/) |

The primary live demo requires an authorized Command Code Studio API key. Keep the app credential on the backend and OpenCode access in its own provider settings. The second live mode needs an AI Studio key. Local routing and bundled map data cover the demo without Google Maps or a paid routing API. Simulated suppliers, fleet, and orders run from local data.

## APIs we build

- **Reads** — `GET /state`, `GET /stream` for server-sent events, `GET /decisions`, and `GET /metrics`.
- **Controls** — Start a scenario, play, pause, change speed, reset, and inject a flood, stock-out, breakdown, or demand change.
- **Orders** — Approve an order. The UI brief also calls for rejection, which the minimum API list leaves unspecified. Define the reject endpoint and state transition in Phase 0 and test repeated and conflicting requests.
- **Reconnect** — Specify event IDs, missed-event delivery, and when the dashboard reloads a current state snapshot.

## Research and review format

For each Phase 0 spec, record the question it answers, the primary source or upstream contract it depends on, the assumption it challenges, its decision, and the downstream test or demo evidence. Link to the canonical contract for fields, units, thresholds, and events.

Codex authors the contracts. OpenCode can review a bounded set of docs against upstream evidence and report exact conflicting passages with proposed fixes. Codex resolves conflicts in the source document and records the change in the consistency report.

First review cases include the missing order rejection API, live Command Code inference versus offline recovery, road graph data versus an offline basemap, and the scorecard baseline when the previous route becomes infeasible.
