# Phase 7 verification

## Metrics and scorecard

The dashboard reads `/metrics` and displays the current and same-snapshot comparison blocks. The bound S2 acceptance run produced:

| Field | Observed |
| --- | --- |
| Closure | 4 directed bridge edges blocked at graph revision 1 |
| Previous route | 36-edge route invalidated |
| Replacement route | 68-edge active detour |
| Before | 0% projected, null ETA, objective null, 1 infeasible order |
| After | 100% projected, 209,936 ms ETA, objective 0.020994, 0 infeasible |
| Delta | +100 percentage points |
| Replan latency | 0 simulated ms |
| Hazard reroutes | 1 |

The synthetic acceptance arithmetic remains in the scenario tests. The dashboard does not hardcode the synthetic 20-second ETA or 0.002 objective for the bound map; those values come from the committed graph and API.

## Approval extension

The S2 browser run added 60 medical kits to C02. The order appeared as pending at ₹60,000, remained stationary before approval, moved to placed after the explicit approval action, and was dispatched. A duplicate approval returns a conflict in tests. Rejection tests release unpicked stock and leave the vehicle available.

## Scenario and replay controls

- S1–S5 and all available modes are selectable.
- Speed controls accept 1×, 5×, and 20×.
- Replay starts after validating the committed transcript, labels recorded content, permits playback speed, and rejects incident/approval mutations.
- The final source limitation is recorded in Phase 6: replay recomputes the deterministic scenario rather than replaying each recorded event byte-for-byte.

## Evidence

`docs/screenshots/s2-groq-reroute-1280x720.png` and `docs/screenshots/s2-groq-verification.json` capture the bound S2 UI, four Groq decisions, blocked edges, route replacement, and scorecard.
