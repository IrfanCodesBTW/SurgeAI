import type { DashboardState } from "../state/dashboardReducer";
import {
  formatAge,
  formatCount,
  formatDateTime,
  formatDuration,
  formatPercent,
  formatQuantity,
  SKU_META,
} from "../lib/format";
import { providerStatus } from "../lib/modeAvailability";
import type { Sku } from "../api/types";

interface ProvenancePanelProps {
  state: DashboardState;
}

function weatherSourceLabel(source: string | null | undefined): string {
  switch (source) {
    case "live":
      return "Live forecast sample";
    case "cached":
      return "Cached forecast sample";
    case "fixture":
      return "Fixture sample";
    default:
      return "Source unknown";
  }
}

export function ProvenancePanel({ state }: ProvenancePanelProps) {
  const snapshot = state.snapshot;
  const weather = snapshot?.weather;
  const current = state.metrics?.current;
  const groq = providerStatus(snapshot, "live_groq");
  const deepseek = providerStatus(snapshot, "live_deepseek");
  const gemini = providerStatus(snapshot, "live_gemini");
  const hazards = snapshot?.hazards ?? [];
  const simulatedHazards = hazards.filter(
    (hazard) => hazard.simulated === true,
  ).length;
  const now = Date.now();

  return (
    <details className="provenance-pop">
      <summary className="provenance-trigger" title="Forecast source and provider readiness">
        Sources
      </summary>
      <div className="provenance-pop-body">
        <div className="provenance-head">
          <h2 id="provenance-heading">Sources &amp; provenance</h2>
          <p className="card-sub">Forecast, provider readiness and counters</p>
        </div>

        <dl className="provenance-grid">
          <div>
            <dt>Weather</dt>
            <dd>{weatherSourceLabel(weather?.source)}</dd>
          </div>
          <div>
            <dt>Observed</dt>
            <dd>
              {weather?.observed_at
                ? `${formatDateTime(weather.observed_at)} · ${formatAge(weather.observed_at, now)}`
                : "No sample"}
            </dd>
          </div>
          <div>
            <dt>Rain</dt>
            <dd>
              {weather?.precipitation_mm !== null &&
              weather?.precipitation_mm !== undefined
                ? `${weather.precipitation_mm} mm${
                    weather.precipitation_probability_pct !== null &&
                    weather.precipitation_probability_pct !== undefined
                      ? ` · ${formatPercent(weather.precipitation_probability_pct)} chance`
                      : ""
                  }`
                : "—"}
            </dd>
          </div>
          <div>
            <dt>Wind</dt>
            <dd>
              {weather?.wind_kph !== null && weather?.wind_kph !== undefined
                ? `${weather.wind_kph} kph`
                : "—"}
            </dd>
          </div>
        </dl>

        <p className="provenance-note">
          <strong>Hazards:</strong> {simulatedHazards} simulated of {hazards.length}.
          Demonstrated road closures are scenario or operator events, not weather
          observations.
        </p>

        <div className="provider-readiness">
          <span
            className={`readiness-dot${groq.available === false ? " is-off" : groq.available === null ? " is-unknown" : ""}`}
            aria-hidden="true"
          />
          <div>
            <strong>{groq.label}</strong>
            <span>
              {groq.available === false
                ? (groq.detail ?? "Not configured")
                : groq.available === null
                  ? "Readiness not reported"
                  : (groq.detail ?? "Configured")}
            </span>
          </div>
          <span
            className={`readiness-dot${deepseek.available === false ? " is-off" : deepseek.available === null ? " is-unknown" : ""}`}
            aria-hidden="true"
          />
          <div>
            <strong>{deepseek.label}</strong>
            <span>
              {deepseek.available === false
                ? (deepseek.detail ?? "Not configured")
                : deepseek.available === null
                  ? "Readiness not reported"
                  : (deepseek.detail ?? "Configured")}
            </span>
          </div>
          <span
            className={`readiness-dot${gemini.available === false ? " is-off" : gemini.available === null ? " is-unknown" : ""}`}
            aria-hidden="true"
          />
          <div>
            <strong>{gemini.label}</strong>
            <span>
              {gemini.available === false
                ? (gemini.detail ?? "Not configured")
                : gemini.available === null
                  ? "Readiness not reported"
                  : (gemini.detail ?? "Configured")}
            </span>
          </div>
        </div>

        <details className="counters-details">
          <summary>Run counters &amp; AI calls</summary>
          {current ? (
            <>
              <dl className="counter-grid">
                <div>
                  <dt>Orders placed</dt>
                  <dd>{formatCount(current.orders_placed)}</dd>
                </div>
                <div>
                  <dt>Orders approved</dt>
                  <dd>{formatCount(current.orders_approved)}</dd>
                </div>
                <div>
                  <dt>LLM attempts</dt>
                  <dd>{formatCount(current.llm_attempts)}</dd>
                </div>
                <div>
                  <dt>Valid responses</dt>
                  <dd>{formatCount(current.llm_valid_responses)}</dd>
                </div>
                <div>
                  <dt>Fallbacks</dt>
                  <dd>{formatCount(current.fallback_decisions)}</dd>
                </div>
                <div>
                  <dt>Sim replan last / max</dt>
                  <dd>
                    {formatDuration(current.last_replan_sim_ms)} /{" "}
                    {formatDuration(current.max_replan_sim_ms)}
                  </dd>
                </div>
                <div>
                  <dt>Wall replan last / max</dt>
                  <dd>
                    {formatDuration(current.last_replan_wall_ms)} /{" "}
                    {formatDuration(current.max_replan_wall_ms)}
                  </dd>
                </div>
              </dl>

              <table className="item-table">
                <caption>Committed demand and delivery by item</caption>
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col">Demand</th>
                    <th scope="col">Delivered</th>
                    <th scope="col">Unmet</th>
                  </tr>
                </thead>
                <tbody>
                  {(current.items ?? []).map((item) => {
                    const meta = SKU_META[item.item as Sku];
                    const unit = item.unit ?? meta?.unit ?? "units";
                    return (
                      <tr key={item.item}>
                        <th scope="row">
                          {meta?.label ?? String(item.item).replaceAll("_", " ")}
                        </th>
                        <td>
                          {formatQuantity(item.demand_quantity)} {unit}
                        </td>
                        <td>
                          {formatQuantity(item.delivered_quantity)} {unit}
                        </td>
                        <td>
                          {formatQuantity(item.unmet_quantity)} {unit}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          ) : (
            <p className="provenance-note">
              No scorecard frame yet. Counters appear after the first committed
              metrics snapshot.
            </p>
          )}
        </details>

        <div className="attribution">
          <p>
            <strong>Attribution:</strong>{" "}
            {snapshot?.provenance?.graph?.attribution ??
              "Road topology © OpenStreetMap contributors"}
            {snapshot?.graph_id ? ` · ${snapshot.graph_id}` : ""}
          </p>
          <p>
            Suppliers, vehicles and camps are simulated entities. Weather samples
            and road topology are attributed inputs. This is a college
            demonstration, not a live emergency service.
          </p>
        </div>
      </div>
    </details>
  );
}
