import { describe, expect, it } from "vitest";
import {
  formatUnmetBuckets,
  hasComparison,
  summarizeScore,
  unmetByUnit,
} from "./metrics";
import type { MetricsPayload } from "../api/types";

const payload: MetricsPayload = {
  run_id: "run-a",
  sim_time_ms: 10_000,
  current: {
    items: [
      {
        item: "drinking_water",
        unit: "L",
        demand_quantity: 100,
        delivered_quantity: 0,
        unmet_quantity: 100,
      },
      {
        item: "medical_kits",
        unit: "kits",
        demand_quantity: 60,
        delivered_quantity: 20,
        unmet_quantity: 40,
      },
    ],
    fulfilment_pct: 12.5,
    weighted_fulfilment_pct: 10,
    avg_eta_ms: 20_000,
    max_eta_ms: 25_000,
    held_order_count: 1,
    replan_count: 1,
    hazard_reroute_count: 1,
    last_replan_sim_ms: 0,
    max_replan_sim_ms: 0,
  },
  comparison: {
    capture_sim_time_ms: 10_000,
    before: {
      projected_fulfilment_pct: 0,
      avg_eta_ms: null,
      infeasible_order_count: 1,
    },
    after: {
      projected_fulfilment_pct: 100,
      projected_weighted_fulfilment_pct: 100,
      avg_eta_ms: 20_000,
      max_eta_ms: 20_000,
    },
    fulfilment_delta_pp: 100,
  },
};

describe("metric projection", () => {
  it("groups unmet quantities by their own unit without adding litres to kits", () => {
    const buckets = unmetByUnit(payload.current?.items);
    expect(buckets).toEqual([
      { unit: "kits", quantity: 40 },
      { unit: "L", quantity: 100 },
    ]);
    expect(formatUnmetBuckets(buckets)).toBe("40 kits · 100 L");
  });

  it("reads comparison after values and keeps null ETA null", () => {
    const score = summarizeScore(payload);
    expect(score.fulfilmentPct).toBe(100);
    expect(score.beforeFulfilmentPct).toBe(0);
    expect(score.deltaPp).toBe(100);
    expect(score.avgEtaMs).toBe(20_000);
    expect(score.maxEtaMs).toBe(20_000);
    expect(hasComparison(payload)).toBe(true);
  });

  it("falls back to current values without inventing a comparison", () => {
    const currentOnly: MetricsPayload = {
      run_id: "run-a",
      current: { ...payload.current, avg_eta_ms: null },
      comparison: null,
    };
    const score = summarizeScore(currentOnly);
    expect(score.fulfilmentPct).toBe(12.5);
    expect(score.avgEtaMs).toBeNull();
    expect(score.beforeFulfilmentPct).toBeNull();
    expect(hasComparison(currentOnly)).toBe(false);
  });

  it("returns unavailable values for a run with no metrics frame", () => {
    const score = summarizeScore({ run_id: "run-a", current: null });
    expect(score.fulfilmentPct).toBeNull();
    expect(score.avgEtaMs).toBeNull();
    expect(formatUnmetBuckets(unmetByUnit([]))).toBe("—");
  });
});
