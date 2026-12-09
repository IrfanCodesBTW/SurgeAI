import type { EventEnvelope, Snapshot } from "../api/types";
import { normalizeSnapshot } from "../api/normalize";

export function makeSnapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    ...normalizeSnapshot({
      schema_version: 1,
      run_id: "run-a",
      last_seq: 0,
      scenario_id: "S2",
      mode: "offline_sim",
      seed: 73,
      graph_id: "hyderabad-musi-v1",
      sim_time_ms: 0,
      status: "paused",
      speed: 1,
      vehicles: [],
      suppliers: [],
      camps: [],
      hazards: [],
      routes: [],
      orders: [],
      available_modes: [
        { mode: "live_deepseek", available: true },
        { mode: "live_gemini", available: true },
        { mode: "offline_sim", available: true },
        { mode: "replay", available: true },
      ],
      approval_threshold_paise: 5_000_000,
    }),
    ...overrides,
  };
}

export function makeEvent(
  seq: number,
  overrides: Partial<EventEnvelope> = {},
): EventEnvelope {
  return {
    event_id: `event-${seq}`,
    seq,
    run_id: "run-a",
    sim_time_ms: seq * 1000,
    type: "SimulationTick",
    schema_version: 1,
    causation_id: null,
    payload: { delta_sim_ms: 1000 },
    ...overrides,
  };
}
