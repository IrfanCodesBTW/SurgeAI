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
    const unit = item.unit ?? SKU_META[item.item as Sku]?.unit ?? "units";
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
      className="floating-card scorecard"
      aria-labelledby="scorecard-heading"
      data-stale={
        state.recovering || state.connection === "reconnecting" || undefined
      }
    >
      <div className="card-head">
        <div>
          <h2 id="scorecard-heading" className="section-label">
            Scorecard
          </h2>
          <p className="card-sub">
            {showComparison
              ? `${formatSimClock(comparison?.capture_sim_time_ms)} → ${formatSimClock(comparison?.deadline_sim_time_ms)}`
              : hasFrame
                ? `Snapshot ${formatSimClock(payload?.sim_time_ms)}`
                : "No scorecard frame"}
          </p>
        </div>
        <details className="score-details">
          <summary className="score-details-trigger">Details</summary>
          <div className="score-details-body">
            <dl className="counter-grid">
              <div>
                <dt>Priority-weighted</dt>
                <dd>{formatPercent(score.weightedFulfilmentPct)}</dd>
              </div>
              <div>
                <dt>Max ETA</dt>
                <dd>{maxEtaValue}</dd>
              </div>
              <div>
                <dt>Orders placed</dt>
                <dd>{formatCount(current?.orders_placed)}</dd>
              </div>
              <div>
                <dt>Orders approved</dt>
                <dd>{formatCount(current?.orders_approved)}</dd>
              </div>
              <div>
                <dt>LLM attempts</dt>
                <dd>{formatCount(current?.llm_attempts)}</dd>
              </div>
              <div>
                <dt>Valid responses</dt>
                <dd>{formatCount(current?.llm_valid_responses)}</dd>
              </div>
              <div>
                <dt>Fallbacks</dt>
                <dd>{formatCount(current?.fallback_decisions)}</dd>
              </div>
              <div>
                <dt>Held orders</dt>
                <dd>{formatCount(score.heldOrderCount)}</dd>
              </div>
            </dl>
            <p className="score-sub">
              Actual delivered: {delivered}
              {showComparison ? " · previous plan → committed plan, same snapshot" : ""}
            </p>
            {state.metricsError ? (
              <p className="inline-warning" role="status">
                Metrics unavailable: {state.metricsError.message}
              </p>
            ) : null}
          </div>
        </details>
      </div>

      <div className="score-grid">
        <article className="score-tile score-tile-wide">
          <span className="score-label">
            {showComparison ? "Projected covered" : "Covered (actual)"}
          </span>
          {showComparison ? (
            <div className="score-comparison">
              <span className="score-before">
                {formatPercent(score.beforeFulfilmentPct)}
              </span>
              <span className="score-arrow" aria-hidden="true">
                →
              </span>
              <span className="score-value">{formatPercent(score.fulfilmentPct)}</span>
            </div>
          ) : (
            <span className="score-value">{formatPercent(score.fulfilmentPct)}</span>
          )}
          <span className="score-sub">
            {showComparison && score.deltaPp !== null
              ? formatPercentagePoints(score.deltaPp)
              : "Committed deliveries"}
          </span>
        </article>

        <article className="score-tile">
          <span className="score-label">Unmet demand</span>
          <span className="score-value score-value-small">{unmet}</span>
          <span className="score-sub">Actual delivered: {delivered}</span>
        </article>

        <article className="score-tile">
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
            max {maxEtaValue}
          </span>
        </article>

        <article className="score-tile">
          <span className="score-label">Hazard reroutes</span>
          <span className="score-value">{formatCount(score.hazardRerouteCount)}</span>
          <span className="score-sub">
            {formatCount(score.replanCount)} replan
            {score.replanCount === 1 ? "" : "s"} · {formatCount(heldCount)} held
          </span>
        </article>

        <article className="score-tile">
          <span className="score-label">Replan latency</span>
          <span className="score-value score-value-small">
            {formatDuration(score.lastReplanSimMs)}
          </span>
          <span className="score-sub">
            sim · max {formatDuration(score.maxReplanSimMs)}
          </span>
        </article>
      </div>

      {!hasRun ? (
        <p className="score-empty">Start a scenario to load the scorecard.</p>
      ) : !hasFrame && !state.loading ? (
        <p className="score-empty">
          Projected coverage appears after the first committed plan; actual
          coverage changes only on delivery.
        </p>
      ) : null}
    </section>
  );
}
