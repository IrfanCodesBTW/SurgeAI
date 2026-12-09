import type { DashboardState } from "../state/dashboardReducer";
import type { MetricsItem, Sku } from "../api/types";
import {
  formatUnmetBuckets,
  hasComparison,
  summarizeScore,
  unmetByUnit,
} from "../lib/metrics";
import {
  formatCount,
  formatDuration,
  formatEta,
  formatPercentagePoints,
  formatPercent,
  formatQuantity,
  formatSimClock,
  SKU_META,
} from "../lib/format";

interface ScorecardProps {
  state: DashboardState;
}

function actualDelivered(items: MetricsItem[] | null | undefined): string {
  const list = Array.isArray(items) ? items : [];
  const byUnit = new Map<string, number>();
  for (const item of list) {
    if (!item) {
      continue;
    }
    const unit =
      item.unit ?? SKU_META[item.item as Sku]?.unit ?? "units";
    byUnit.set(
      unit,
      (byUnit.get(unit) ?? 0) + Math.max(0, item.delivered_quantity ?? 0),
    );
  }
  if (byUnit.size === 0) {
    return "—";
  }
  return [...byUnit.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([unit, quantity]) => `${formatQuantity(quantity)} ${unit}`)
    .join(" · ");
}

export function Scorecard({ state }: ScorecardProps) {
  const payload = state.metrics;
  const score = summarizeScore(payload);
  const comparison = payload?.comparison ?? null;
  const showComparison = hasComparison(payload);
  const current = payload?.current ?? null;
  const unmet = formatUnmetBuckets(unmetByUnit(current?.items));
  const delivered = actualDelivered(current?.items);
  const hasRun = Boolean(state.snapshot?.run_id);
  const hasFrame = Boolean(current || comparison);
  const heldCount = score.heldOrderCount ?? 0;
  const etaText = (value: number | null, held: number): string => {
    if (value !== null) {
      return formatEta(value);
    }
    return held > 0 ? "Infeasible" : "—";
  };
  const etaValue = hasFrame ? etaText(score.avgEtaMs, heldCount) : "—";
  const maxEtaValue = hasFrame ? etaText(score.maxEtaMs, heldCount) : "—";
  const beforeEtaValue = comparison?.before
    ? etaText(
        comparison.before.avg_eta_ms ?? null,
        comparison.before.infeasible_order_count ?? 0,
      )
    : "—";

  return (
    <section
      id="scorecard"
      className="scorecard"
      aria-labelledby="scorecard-heading"
      data-stale={
        state.recovering || state.connection === "reconnecting" || undefined
      }
    >
      <div className="scorecard-heading">
        <div className="scorecard-title">
          <h2 id="scorecard-heading">Scorecard</h2>
          <span className="chip chip-mini">
            {showComparison
              ? `Same-snapshot comparison · ${formatSimClock(comparison?.capture_sim_time_ms)} → ${formatSimClock(comparison?.deadline_sim_time_ms)}`
              : hasFrame
                ? `Current snapshot · ${formatSimClock(payload?.sim_time_ms)}`
                : "No scorecard frame"}
          </span>
        </div>
        {state.metricsError ? (
          <span className="inline-warning" role="status">
            Metrics unavailable: {state.metricsError.message}
          </span>
        ) : null}
      </div>

      <div className="scorecard-grid">
        <article className="score-card score-card-wide">
          <span className="score-label">
            {showComparison ? "Projected demand covered" : "Demand covered (actual)"}
          </span>
          {showComparison ? (
            <div className="score-comparison">
              <span className="score-before" title="Previous plan on the same frozen snapshot">
                {formatPercent(score.beforeFulfilmentPct)}
              </span>
              <span className="score-arrow" aria-hidden="true">
                →
              </span>
              <span className="score-value">{formatPercent(score.fulfilmentPct)}</span>
              {score.deltaPp !== null ? (
                <span className="score-delta">
                  {formatPercentagePoints(score.deltaPp)} projected
                </span>
              ) : null}
            </div>
          ) : (
            <span className="score-value">{formatPercent(score.fulfilmentPct)}</span>
          )}
          <span className="score-sub">
            {showComparison
              ? "Previous plan → committed plan, same hazard and demand snapshot"
              : "Committed deliveries at this snapshot"}
          </span>
        </article>

        <article className="score-card">
          <span className="score-label">Priority-weighted coverage</span>
          {showComparison ? (
            <div className="score-comparison">
              <span className="score-before">
                {formatPercent(score.beforeWeightedFulfilmentPct)}
              </span>
              <span className="score-arrow" aria-hidden="true">
                →
              </span>
              <span className="score-value">
                {formatPercent(score.weightedFulfilmentPct)}
              </span>
            </div>
          ) : (
            <span className="score-value">
              {formatPercent(score.weightedFulfilmentPct)}
            </span>
          )}
          <span className="score-sub">P1 ×3 · P2 ×2 · P3 ×1, averaged by item</span>
        </article>

        <article className="score-card">
          <span className="score-label">Unmet demand</span>
          <span className="score-value score-value-small">{unmet}</span>
          <span className="score-sub">Actual delivered: {delivered}</span>
        </article>

        <article className="score-card">
          <span className="score-label">Remaining ETA</span>
          <span
            className={`score-value${etaValue === "Infeasible" ? " is-infeasible" : ""}`}
          >
            {etaValue}
          </span>
          <span className="score-sub">
            {showComparison && comparison?.before
              ? `Before ${beforeEtaValue} · `
              : ""}
            max {maxEtaValue} · {formatCount(score.heldOrderCount)} held
          </span>
        </article>

        <article className="score-card">
          <span className="score-label">Hazard reroutes</span>
          <span className="score-value">{formatCount(score.hazardRerouteCount)}</span>
          <span className="score-sub">
            {formatCount(score.replanCount)} replan
            {score.replanCount === 1 ? "" : "s"} · {formatCount(score.heldOrderCount)} held
          </span>
        </article>

        <article className="score-card">
          <span className="score-label">Replan latency</span>
          <span className="score-value score-value-small">
            {formatDuration(score.lastReplanSimMs)}
          </span>
          <span className="score-sub">
            last sim · max {formatDuration(score.maxReplanSimMs)} · wall and sim
            kept separate
          </span>
        </article>
      </div>

      {!hasRun ? (
        <p className="scorecard-empty">
          Start a scenario to load the current scorecard and same-snapshot
          comparison.
        </p>
      ) : !hasFrame && !state.loading ? (
        <p className="scorecard-empty">
          No scorecard values yet. A projected plan appears after the first
          committed plan; actual coverage changes only on delivery.
        </p>
      ) : null}
    </section>
  );
}
