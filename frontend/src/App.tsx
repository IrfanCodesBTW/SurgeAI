import { useEffect, useState } from "react";
import type { RunMode } from "./api/types";
import { useDashboard } from "./hooks/useDashboard";
import { useRoads } from "./hooks/useRoads";
import { Header } from "./components/Header";
import { StatusBanner } from "./components/StatusBanner";
import { MapPanel } from "./components/MapPanel";
import { DecisionFeed } from "./components/DecisionFeed";
import { ApprovalPanel } from "./components/ApprovalPanel";
import { ProvenancePanel } from "./components/ProvenancePanel";
import { Scorecard } from "./components/Scorecard";

function AppFooter() {
  return (
    <footer className="app-footer" role="contentinfo">
      <p>
        <strong>Disclosure:</strong> weather and road topology are attributed
        inputs. Suppliers, vehicles, camps and demonstrated hazards are
        simulated. ReliefSwarm is a college demonstration, not a live emergency
        service.
      </p>
      <p className="footer-right">
        Road data{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors
        </a>
        <span aria-hidden="true"> · </span>
        Local vector layer, no remote tiles
      </p>
    </footer>
  );
}

export default function App() {
  const { state, permissions, lastAnnouncement, actions } = useDashboard();
  const roads = useRoads(state.snapshot?.graph_id ?? null);
  const [scenarioId, setScenarioId] = useState("S2");
  const [mode, setMode] = useState<RunMode>("live_deepseek");
  const runId = state.snapshot?.run_id ?? null;

  useEffect(() => {
    const snapshot = state.snapshot;
    if (!snapshot?.scenario_id || !snapshot.mode) {
      return;
    }
    setScenarioId(snapshot.scenario_id);
    setMode(snapshot.mode);
    // Only follow the active run; do not overwrite a choice made before Start.
  }, [runId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && state.selectedEdge) {
        actions.selectEdge(null);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [state.selectedEdge, actions]);

  return (
    <div className="app-shell">
      <nav className="skip-links" aria-label="Skip links">
        <a href="#map-panel">Skip to map</a>
        <a href="#decision-feed">Skip to decisions</a>
        <a href="#scorecard">Skip to scorecard</a>
      </nav>

      <Header
        state={state}
        permissions={permissions}
        scenarioId={scenarioId}
        mode={mode}
        onScenarioChange={setScenarioId}
        onModeChange={setMode}
        onStart={() => {
          void actions.startScenario(scenarioId, mode);
        }}
        onPlay={() => {
          void actions.play();
        }}
        onPause={() => {
          void actions.pause();
        }}
        onReset={() => {
          void actions.reset();
        }}
        onSpeed={(speed) => {
          void actions.setSpeed(speed);
        }}
      />

      <StatusBanner
        state={state}
        onRetry={() => {
          void actions.retrySnapshot();
        }}
        onDismissError={actions.dismissError}
      />

      <main
        id="main-content"
        className="dashboard-main"
        data-stale={
          state.recovering || state.connection === "reconnecting" || undefined
        }
      >
        <MapPanel
          state={state}
          permissions={permissions}
          roads={roads.index}
          roadsLoading={roads.loading}
          roadsError={roads.error?.message ?? null}
          onRetryRoads={roads.retry}
          onSelectEdge={actions.selectEdge}
          onFloodEdge={(edge) => {
            void actions.floodEdge(edge);
          }}
        />

        <aside className="side-column" aria-label="Decisions, approvals and sources">
          <DecisionFeed
            state={state}
            decisions={state.decisions}
            mode={state.snapshot?.mode ?? null}
          />
          <ApprovalPanel
            state={state}
            permissions={permissions}
            mode={state.snapshot?.mode ?? null}
            onApprove={(orderId) => {
              void actions.approveOrder(orderId);
            }}
            onReject={(orderId) => {
              void actions.rejectOrder(orderId);
            }}
            onAddMedicalDemand={() => {
              void actions.addMedicalDemand();
            }}
          />
          <ProvenancePanel state={state} />
        </aside>
      </main>

      <Scorecard state={state} />
      <AppFooter />

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {lastAnnouncement ? (
          <span key={lastAnnouncement.id}>{lastAnnouncement.message}</span>
        ) : null}
      </div>
    </div>
  );
}
