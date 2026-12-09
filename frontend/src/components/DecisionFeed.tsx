import type { Decision, RunMode } from "../api/types";
import type { DashboardState } from "../state/dashboardReducer";
import { decisionBadge, providerLabel } from "../lib/provenance";
import { formatSimClock } from "../lib/format";
import { SectionLabel } from "./ui/primitives";

interface DecisionFeedProps {
  state: DashboardState;
  decisions: Decision[];
  mode: RunMode | null;
}

function agentLabel(agent: string): string {
  return agent
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function agentInitial(agent: string): string {
  const role = agent.replace(/_advisor$/, "").replaceAll("_", " ");
  return role.charAt(0).toUpperCase();
}

export function DecisionFeed({ state, decisions, mode }: DecisionFeedProps) {
  const hasRun = Boolean(state.snapshot?.run_id);
  const replay = mode === "replay";
  const sourceCounts = decisions.reduce<Record<string, number>>((counts, item) => {
    const badge = decisionBadge(item, mode);
    counts[badge.label] = (counts[badge.label] ?? 0) + 1;
    return counts;
  }, {});

  return (
    <section
      id="decision-feed"
      className="floating-card decision-panel"
      aria-labelledby="decision-heading"
      data-stale={
        state.recovering || state.connection === "reconnecting" || undefined
      }
    >
      <div className="card-head">
        <div>
          <SectionLabel>Decision feed</SectionLabel>
          <p className="card-sub" id="decision-heading">
            {hasRun
              ? `${decisions.length} recorded ${decisions.length === 1 ? "decision" : "decisions"}`
              : "No active run"}
          </p>
        </div>
        <div className="feed-counts">
          {Object.entries(sourceCounts).map(([label, count]) => (
            <span key={label} className="feed-count">
              {label} {count}
            </span>
          ))}
        </div>
      </div>

      {replay ? (
        <p className="recorded-banner">
          <span aria-hidden="true">▶</span> Recorded content. Badges show the
          original source, not a new live call.
        </p>
      ) : null}

      {state.decisionsError && decisions.length === 0 ? (
        <p className="inline-warning" role="status">
          Decision history is unavailable: {state.decisionsError.message}
        </p>
      ) : null}

      <div
        className="decision-scroll"
        role="region"
        aria-label="Decision history"
        tabIndex={0}
      >
        {state.loading && decisions.length === 0 ? (
          <div className="empty-state">
            <span className="spinner" aria-hidden="true" />
            <strong>Loading decision history</strong>
            <p>Waiting for the first snapshot.</p>
          </div>
        ) : !hasRun ? (
          <div className="empty-state">
            <strong>Start a scenario to see decisions</strong>
            <p>
              Agent actions appear here with their source, rationale and
              considered alternatives.
            </p>
          </div>
        ) : decisions.length === 0 ? (
          <div className="empty-state">
            <strong>No decisions recorded yet</strong>
            <p>
              Press Play. When the route or dispatcher agent commits an action,
              its reason appears here.
            </p>
          </div>
        ) : (
          <ol className="decision-list" role="list">
            {decisions.map((decision) => {
              const badge = decisionBadge(decision, mode);
              return (
                <li key={decision.decision_id} className="decision-item">
                  <article aria-labelledby={`decision-${decision.decision_id}`}>
                    <div className="decision-topline">
                      <span
                        className="agent-avatar"
                        data-agent={decision.agent}
                        aria-hidden="true"
                      >
                        {agentInitial(decision.agent)}
                      </span>
                      <span className="decision-agent">
                        {agentLabel(decision.agent)}
                      </span>
                      <span className="decision-time">
                        {formatSimClock(decision.sim_time_ms)}
                      </span>
                      <span
                        className={`badge badge-${badge.tone}`}
                        title={badge.title}
                      >
                        {badge.label}
                      </span>
                      {badge.recorded ? (
                        <span className="badge badge-recorded">Recorded</span>
                      ) : null}
                    </div>
                    <h3
                      id={`decision-${decision.decision_id}`}
                      className="decision-action"
                    >
                      {decision.action}
                    </h3>
                    {decision.outcome ? (
                      <p className="decision-outcome">{decision.outcome}</p>
                    ) : null}
                    <details className="why-disclosure">
                      <summary>Why?</summary>
                      <div className="why-body">
                        {decision.rationale ? (
                          <p>{decision.rationale}</p>
                        ) : (
                          <p>No rationale recorded for this decision.</p>
                        )}
                        {decision.inputs_summary ? (
                          <p className="why-inputs">
                            <span>Inputs</span> {decision.inputs_summary}
                          </p>
                        ) : null}
                        {(decision.alternatives_considered ?? []).length > 0 ? (
                          <>
                            <p className="why-label">Alternatives considered</p>
                            <ul>
                              {(decision.alternatives_considered ?? []).map(
                                (alternative) => (
                                  <li key={alternative}>{alternative}</li>
                                ),
                              )}
                            </ul>
                          </>
                        ) : null}
                        <dl className="why-meta">
                          <div>
                            <dt>Source</dt>
                            <dd>{decision.source}</dd>
                          </div>
                          <div>
                            <dt>Provider</dt>
                            <dd>
                              {decision.provider
                                ? providerLabel(decision.provider)
                                : "—"}
                            </dd>
                          </div>
                          {decision.model_id ? (
                            <div>
                              <dt>Model</dt>
                              <dd>{decision.model_id}</dd>
                            </div>
                          ) : null}
                          {decision.causation_id ? (
                            <div>
                              <dt>Causation</dt>
                              <dd className="mono">{decision.causation_id}</dd>
                            </div>
                          ) : null}
                        </dl>
                      </div>
                    </details>
                  </article>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
