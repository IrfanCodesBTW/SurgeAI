import { describe, expect, it } from "vitest";
import {
  dashboardReducer,
  initialDashboardState,
  type DashboardState,
} from "./dashboardReducer";
import { makeEvent, makeSnapshot } from "../test/fixtures";
import type { Decision } from "../api/types";

function loadedState(overrides: Partial<DashboardState> = {}): DashboardState {
  const state = dashboardReducer(initialDashboardState, {
    type: "snapshot_loaded",
    snapshot: makeSnapshot({ last_seq: 10, sim_time_ms: 10_000 }),
    at: 1,
  });
  return { ...state, ...overrides };
}

const decision: Decision = {
  decision_id: "d1",
  run_id: "run-a",
  sim_time_ms: 10_000,
  agent: "route",
  action: "Plan replacement route",
  source: "rule",
};

describe("dashboard reducer event transport", () => {
  it("deduplicates equal and older sequence IDs", () => {
    const state = loadedState();
    const duplicate = dashboardReducer(state, {
      type: "stream_event",
      event: makeEvent(10, { sim_time_ms: 12_000 }),
      at: 2,
    });
    expect(duplicate).toBe(state);

    const older = dashboardReducer(state, {
      type: "stream_event",
      event: makeEvent(9),
      at: 2,
    });
    expect(older).toBe(state);

    const next = dashboardReducer(state, {
      type: "stream_event",
      event: makeEvent(11, { sim_time_ms: 11_000 }),
      at: 2,
    });
    expect(next.snapshot?.last_seq).toBe(11);
  });

  it("keeps last sequence and authoritative clock monotonic", () => {
    const state = loadedState();
    const first = dashboardReducer(state, {
      type: "stream_event",
      event: makeEvent(12, { sim_time_ms: 15_000 }),
      at: 2,
    });
    expect(first.snapshot?.sim_time_ms).toBe(15_000);

    const outOfOrder = dashboardReducer(first, {
      type: "stream_event",
      event: makeEvent(11, { sim_time_ms: 14_000 }),
      at: 3,
    });
    expect(outOfOrder).toBe(first);

    const second = dashboardReducer(first, {
      type: "stream_event",
      event: makeEvent(13, { sim_time_ms: 10_000 }),
      at: 3,
    });
    expect(second.snapshot?.last_seq).toBe(13);
    expect(second.snapshot?.sim_time_ms).toBe(15_000);
  });

  it("ignores events from an old run without moving the new cursor", () => {
    const state = loadedState();
    const next = dashboardReducer(state, {
      type: "stream_event",
      event: makeEvent(99, { run_id: "run-old", sim_time_ms: 99_000 }),
      at: 2,
    });
    expect(next.snapshot?.last_seq).toBe(10);
    expect(next.snapshot?.sim_time_ms).toBe(10_000);
    expect(next.ignoredEventCount).toBe(1);
  });

  it("advances the cursor but ignores unsupported event schema versions", () => {
    const state = loadedState({
      decisions: [decision],
      metrics: {
        run_id: "run-a",
        current: { fulfilment_pct: 10 },
      },
    });
    const next = dashboardReducer(state, {
      type: "stream_event",
      event: makeEvent(11, { schema_version: 2 }),
      at: 2,
    });
    expect(next.snapshot?.last_seq).toBe(11);
    expect(next.domainRevision).toBe(state.domainRevision);
    expect(next.announcements.at(-1)?.message).toContain(
      "unsupported schema version",
    );
  });

  it("does not count ticks as domain revisions", () => {
    const state = loadedState();
    const tick = dashboardReducer(state, {
      type: "stream_event",
      event: makeEvent(11, { type: "SimulationTick" }),
      at: 2,
    });
    expect(tick.domainRevision).toBe(state.domainRevision);

    const domain = dashboardReducer(tick, {
      type: "stream_event",
      event: makeEvent(12, {
        type: "RoadBlocked",
        payload: { edge: [2, 3, 0], graph_revision: 2, hazard_id: "h1" },
      }),
      at: 3,
    });
    expect(domain.domainRevision).toBe(state.domainRevision + 1);
    expect(domain.announcements.at(-1)?.message).toBe(
      "Road [2,3,0] blocked",
    );
  });
});

describe("dashboard reducer snapshots and runs", () => {
  it("enters recovery on snapshot_required and clears it on a newer snapshot", () => {
    const state = loadedState();
    const recovering = dashboardReducer(state, {
      type: "snapshot_required",
      reason: "gap",
      at: 2,
    });
    expect(recovering.recovering).toBe(true);
    expect(recovering.connection).toBe("reconnecting");

    const recovered = dashboardReducer(recovering, {
      type: "snapshot_loaded",
      snapshot: makeSnapshot({ last_seq: 14, sim_time_ms: 14_000 }),
      at: 3,
    });
    expect(recovered.recovering).toBe(false);
    expect(recovered.snapshot?.last_seq).toBe(14);

    const older = dashboardReducer(recovered, {
      type: "snapshot_loaded",
      snapshot: makeSnapshot({ last_seq: 12, sim_time_ms: 12_000 }),
      at: 4,
    });
    expect(older).toBe(recovered);
  });

  it("clears run-scoped selections and caches when the run changes", () => {
    const state = loadedState({
      decisions: [decision],
      metrics: { run_id: "run-a", current: { fulfilment_pct: 50 } },
      selectedEdge: [2, 3, 0],
      medicalDemandRunId: "run-a",
      floodResult: {
        edge: [2, 3, 0],
        accepted: true,
        message: "ok",
        at: 1,
      },
    });
    const switched = dashboardReducer(state, {
      type: "snapshot_loaded",
      snapshot: makeSnapshot({
        run_id: "run-b",
        last_seq: 5,
        sim_time_ms: 0,
      }),
      at: 2,
    });
    expect(switched.decisions).toEqual([]);
    expect(switched.metrics).toBeNull();
    expect(switched.selectedEdge).toBeNull();
    expect(switched.floodResult).toBeNull();
    expect(switched.snapshot?.run_id).toBe("run-b");
    expect(switched.snapshot?.last_seq).toBe(5);
  });

  it("rejects decisions and metrics for a different run", () => {
    const state = loadedState();
    const staleDecisions = dashboardReducer(state, {
      type: "decisions_loaded",
      runId: "run-b",
      items: [decision],
    });
    expect(staleDecisions.decisions).toEqual([]);

    const staleMetrics = dashboardReducer(state, {
      type: "metrics_loaded",
      payload: { run_id: "run-b", current: { fulfilment_pct: 80 } },
    });
    expect(staleMetrics.metrics).toBeNull();
  });

  it("merges duplicate decisions once and sorts by simulation time", () => {
    const later = { ...decision, decision_id: "d2", sim_time_ms: 20_000 };
    const state = dashboardReducer(loadedState(), {
      type: "decisions_loaded",
      runId: "run-a",
      items: [later, decision, decision],
    });
    expect(state.decisions.map((item) => item.decision_id)).toEqual([
      "d1",
      "d2",
    ]);
  });
});

describe("dashboard reducer commands", () => {
  it("tracks and clears pending commands", () => {
    const started = dashboardReducer(loadedState(), {
      type: "command_started",
      command: "flood",
      label: "Flood",
      key: "key-1",
      at: 10,
    });
    expect(started.pending.flood?.key).toBe("key-1");

    const failed = dashboardReducer(started, {
      type: "command_failed",
      command: "flood",
      error: { code: "ROAD_ALREADY_BLOCKED", message: "Blocked" },
      at: 11,
    });
    expect(failed.pending.flood).toBeUndefined();
    expect(failed.error?.code).toBe("ROAD_ALREADY_BLOCKED");
  });

  it("records only the current run as accepting medical demand", () => {
    const accepted = dashboardReducer(loadedState(), {
      type: "medical_demand_accepted",
      runId: "run-a",
    });
    expect(accepted.medicalDemandRunId).toBe("run-a");
  });
});
