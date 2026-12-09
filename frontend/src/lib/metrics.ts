import type { MetricsCurrent, MetricsItem, MetricsPayload, Sku } from "../api/types";
import { SKU_META, formatQuantity } from "./format";

export interface UnmetBucket {
  unit: string;
  quantity: number;
}

function unitForItem(item: MetricsItem): string {
  if (item.unit && item.unit.trim() !== "") {
    return item.unit;
  }
  return SKU_META[item.item as Sku]?.unit ?? "units";
}

export function unmetByUnit(
  items: MetricsItem[] | null | undefined,
): UnmetBucket[] {
  const buckets = new Map<string, number>();
  for (const item of items ?? []) {
    const unit = unitForItem(item);
    const unmet = Math.max(0, item.unmet_quantity ?? 0);
    const demand = Math.max(0, item.demand_quantity ?? 0);
    if (demand <= 0 && unmet <= 0) {
      continue;
    }
    buckets.set(unit, (buckets.get(unit) ?? 0) + unmet);
  }
  return Array.from(buckets, ([unit, quantity]) => ({ unit, quantity })).sort(
    (a, b) => a.unit.localeCompare(b.unit),
  );
}

export function formatUnmetBuckets(buckets: UnmetBucket[]): string {
  if (buckets.length === 0) {
    return "—";
  }
  return buckets
    .map((bucket) => `${formatQuantity(bucket.quantity)} ${bucket.unit}`)
    .join(" · ");
}

export interface ScoreSummary {
  fulfilmentPct: number | null;
  weightedFulfilmentPct: number | null;
  beforeFulfilmentPct: number | null;
  beforeWeightedFulfilmentPct: number | null;
  deltaPp: number | null;
  avgEtaMs: number | null;
  maxEtaMs: number | null;
  beforeAvgEtaMs: number | null;
  afterAvgEtaMs: number | null;
  heldOrderCount: number | null;
  replanCount: number | null;
  hazardRerouteCount: number | null;
  lastReplanSimMs: number | null;
  maxReplanSimMs: number | null;
}

/**
 * Read only the documented metric fields. A comparison supplies the
 * same-snapshot before/after projection; otherwise the current scorecard is
 * shown. Missing values stay null so the UI can render them as unavailable.
 */
export function summarizeScore(
  payload: MetricsPayload | null,
  current: MetricsCurrent | null | undefined = payload?.current,
): ScoreSummary {
  const comparison = payload?.comparison ?? null;
  const after = comparison?.after ?? null;
  const before = comparison?.before ?? null;
  return {
    fulfilmentPct:
      after?.projected_fulfilment_pct ?? current?.fulfilment_pct ?? null,
    weightedFulfilmentPct:
      after?.projected_weighted_fulfilment_pct ??
      current?.weighted_fulfilment_pct ??
      null,
    beforeFulfilmentPct: before?.projected_fulfilment_pct ?? null,
    beforeWeightedFulfilmentPct:
      before?.projected_weighted_fulfilment_pct ?? null,
    deltaPp: comparison?.fulfilment_delta_pp ?? null,
    avgEtaMs: after?.avg_eta_ms ?? current?.avg_eta_ms ?? null,
    maxEtaMs: after?.max_eta_ms ?? current?.max_eta_ms ?? null,
    beforeAvgEtaMs: before?.avg_eta_ms ?? null,
    afterAvgEtaMs: after?.avg_eta_ms ?? null,
    heldOrderCount: current?.held_order_count ?? null,
    replanCount: current?.replan_count ?? null,
    hazardRerouteCount: current?.hazard_reroute_count ?? null,
    lastReplanSimMs: current?.last_replan_sim_ms ?? null,
    maxReplanSimMs: current?.max_replan_sim_ms ?? null,
  };
}

export function hasComparison(payload: MetricsPayload | null): boolean {
  return Boolean(payload?.comparison?.before || payload?.comparison?.after);
}
