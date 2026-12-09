# Role narration specifications

## Implementation status

Surge AI does **not** run five autonomous agents that own state and talk over a bus. The implemented design is:

- `backend/app/runtime/engine.py` owns every state transition: routing, reservations, capacity, approvals, movement, replanning and delivery.
- `backend/app/agents/roles.py` defines five role narrators: Hazard, Fleet, Supplier, Route and Dispatcher. Each is a thin `RoleAgent` wrapper around the shared `Narrator`.
- `backend/app/llm/adapter.py` calls a live provider only to explain a decision the engine has already committed. The result is validated against `backend/app/llm/schemas.py` and recorded as decision provenance.
- There is no event bus, no per-role tool process, no agent-to-agent message and no ADK multi-agent graph in this repository. `backend/app/bus/` was removed in round 2 because nothing imported it.

This shape is deliberate: a model can never add a blocked edge, change stock, exceed capacity, approve an order, or move a vehicle. Offline and replay modes make no provider calls.

## Shared narration contract

`Narrator.explain` receives a role, an action name, a facts dictionary produced by the engine, and a deterministic fallback sentence.

- The prompt asks for JSON with exactly one key, `summary`, maximum 250 characters, and explicitly forbids inventing identifiers, quantities, availability, routes or ETAs.
- The response is parsed with `Advice`, which forbids extra keys and caps `summary` at 250 characters.
- Live requests use temperature 0, `max_tokens=400`, a 4-second client timeout inside a 5-second deadline, and at most one retry.
- A provider failure, timeout or invalid response is recorded as `source="fallback"` with no provider or model ID. It never blocks the deterministic decision.
- The provider order is Groq first, Command Code DeepSeek second, direct Gemini on the separate judging path, then the local rule fallback.
- Replay and `offline_sim` return the deterministic sentence directly and make zero provider calls.

## Roles

| Role | Narrated actions | Facts supplied | Fallback behaviour |
| --- | --- | --- | --- |
| Hazard | `block_road`, `apply_composite_incident` | blocked directed edges, source, severity, simulated flag, graph revision | States that the closure is an injected or scenario hazard, not an observed road condition |
| Fleet | `transfer_cargo`, `pause_at_junction` | vehicle, position, cargo, candidate replacement IDs, selected vehicle | States the stable vehicle-ID tie, capacity result and custody transfer |
| Supplier | `source_order` | supplier ID, available by SKU, vehicle ID, ETA, order status | States the selected supplier, available stock, vehicle and ETA |
| Route | `hold_delivery`, `commit_detour` | old edges, blocked edges, accepted route ID and edges, ETA, graph revision | States that the replacement excludes every closed edge, or that no path remains and cargo is held |
| Dispatcher | `revise_plan` | selected plan ID, order ID, revision, route ID, approval state | States that closure, stock, capacity and order-state checks passed and one revision committed |

The engine also records rule-only decisions such as `load_weather`, `rank_supplier`, `validate_route`, `create_plan`, `prepare_vehicle`, `commit_delivery`, `approve_order` and `reject_order`. These never call a model.

## Decision trace

Every decision carries `agent`, `action`, `inputs_summary`, `rationale`, `alternatives_considered`, `outcome`, `source`, `provider`, `model_id` and an optional causation ID. The dashboard shows the source (`rule`, `llm` or `fallback`) next to the provider badge so a reviewer can distinguish a live explanation from a deterministic sentence.

## Not implemented, and not claimed

The following remain design ideas only:

- A broker-style bus with per-role consumption keys.
- Per-role tool processes that read or write domain state.
- ADK `LlmAgent` instances per role with function tools.
- Agent-to-agent delegation or negotiation.

If any of these are added later, this file, `docs/02_ARCHITECTURE.md`, the README and `scripts/check_claims.sh` must be updated in the same change.

## Verification

- `backend/tests/test_agents.py` covers model success, retry-then-fallback, invalid JSON and role names.
- `backend/tests/test_scenarios.py` and `backend/tests/test_bound_s2.py` prove the deterministic decisions and the S2 detour.
- `backend/tests/test_replay.py` proves the recorded replay validates and makes no provider calls.
- `scripts/check_claims.sh` fails if the retired agent-count, event-sharing or broker wording reappears.
