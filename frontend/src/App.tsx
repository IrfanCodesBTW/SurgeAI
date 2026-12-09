import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { EdgeRef, RunMode } from "./api/types";
import { useDashboard } from "./hooks/useDashboard";
import { useRoads } from "./hooks/useRoads";
import { roadStates } from "./lib/roads";
import { edgeKey } from "./lib/edges";
import { Header, type MapView } from "./components/Header";
import { StatusBanner } from "./components/StatusBanner";
import { DecisionFeed } from "./components/DecisionFeed";
import { ApprovalPanel } from "./components/ApprovalPanel";
import { Scorecard } from "./components/Scorecard";
import { EntityCard, ReliefNow } from "./components/ReliefNow";

const MapPanel = lazy(() =>
  import("./components/MapPanel").then((module) => ({ default: module.MapPanel })),
);

function AppFooter() {
  return (
    <footer className="app-footer" role="contentinfo">
      <p>
        <strong>Disclosure:</strong> weather and road topology are attributed
        inputs. Suppliers, vehicles, camps and demonstrated hazards are simulated.
        Surge AI is a college demonstration, not a live emergency service.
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
  const [mode, setMode] = useState<RunMode>("live_groq");
  const [mapView, setMapView] = useState<MapView>("live");
  const [compact, setCompact] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [selectedCampId, setSelectedCampId] = useState<string | null>(null);
  const [focusEdge, setFocusEdge] = useState<EdgeRef | null>(null);
  const initialModeApplied = useRef(false);
  const runId = state.snapshot?.run_id ?? null;
  const autoVehicleId =
    state.snapshot?.vehicles.find((vehicle) => vehicle.status === "en_route")
      ?.vehicle_id ?? null;
  const effectiveVehicleId = selectedVehicleId ?? autoVehicleId;
  const roadSummary = useMemo(
    () => roadStates(state.snapshot),
    [state.snapshot?.hazards, state.snapshot?.routes],
  );
  const selectedStatus = state.selectedEdge
    ? (roadSummary.states.get(edgeKey(state.selectedEdge)) ?? "open")
    : null;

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
    const snapshot = state.snapshot;
    if (initialModeApplied.current || !snapshot || snapshot.run_id) {
      return;
    }
    const modes = snapshot.available_modes
      .filter((entry) => entry.available)
      .map((entry) => entry.mode);
    if (modes.length === 0) {
      return;
    }
    initialModeApplied.current = true;
    if (modes.includes("live_gemini")) {
      setMode("live_gemini"); // judging profile
    } else if (modes.includes("live_groq")) {
      setMode("live_groq");
    } else if (modes.includes("live_deepseek")) {
      setMode("live_deepseek");
    } else if (modes.includes("offline_sim")) {
      setMode("offline_sim");
    }
  }, [state.snapshot]);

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

  const clearSelection = () => {
    actions.selectEdge(null);
    setSelectedVehicleId(null);
    setSelectedCampId(null);
  };

  const selectRoad = (edge: EdgeRef | null) => {
    actions.selectEdge(edge);
    if (edge) {
      setSelectedVehicleId(null);
      setSelectedCampId(null);
    }
  };

  const searchRoad = (edge: EdgeRef) => {
    actions.selectEdge(edge);
    setSelectedVehicleId(null);
    setSelectedCampId(null);
    setFocusEdge(edge);
  };

  const selectVehicle = (vehicleId: string | null) => {
    setSelectedVehicleId(vehicleId);
    setSelectedCampId(null);
    actions.selectEdge(null);
  };

  const selectCamp = (campId: string | null) => {
    setSelectedCampId(campId);
    setSelectedVehicleId(null);
    actions.selectEdge(null);
  };

  const reviewApprovals = () => {
    const panel = document.getElementById("approval-panel");
    panel?.scrollIntoView({ block: "nearest" });
    const focusable = panel?.querySelector<HTMLElement>(
      "button, summary, [tabindex]",
    );
    focusable?.focus();
  };

  return (
    <div className="app-shell" data-compact={compact || undefined}>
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
        roads={roads.index.roads}
        mapView={mapView}
        compact={compact}
        onScenarioChange={setScenarioId}
        onModeChange={setMode}
        onMapViewChange={setMapView}
        onToggleCompact={() => {
          setCompact((value) => !value);
        }}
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
        onSearchRoad={searchRoad}
        onSearchVehicle={selectVehicle}
        onSearchCamp={selectCamp}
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
        <Suspense
          fallback={
            <div className="map-loading" role="status" aria-live="polite">
              Loading map…
            </div>
          }
        >
          <MapPanel
            state={state}
            permissions={permissions}
            roads={roads.index}
            roadsLoading={roads.loading}
            roadsError={roads.error?.message ?? null}
            view={mapView}
            selectedVehicleId={effectiveVehicleId}
            selectedCampId={selectedCampId}
            focusEdge={focusEdge}
            onRetryRoads={roads.retry}
            onSelectRoad={selectRoad}
            onSelectVehicle={selectVehicle}
            onSelectCamp={selectCamp}
            onFloodEdge={(edge) => {
              void actions.floodEdge(edge);
            }}
          />
        </Suspense>

        <div
          className="rail-right"
          role="region"
          aria-label="Entity, decisions and approvals"
        >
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
          <EntityCard
            state={state}
            roads={roads.index}
            selectedEdge={state.selectedEdge}
            selectedStatus={selectedStatus}
            selectedVehicleId={effectiveVehicleId}
            selectedCampId={selectedCampId}
            onFlood={(edge) => {
              void actions.floodEdge(edge);
            }}
            onClear={clearSelection}
          />
        </div>

        <Scorecard state={state} />

        <div className="rail-left" role="region" aria-label="Fleet summary">
          <ReliefNow state={state} onReviewApprovals={reviewApprovals} />
        </div>
      </main>

      <AppFooter />

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {lastAnnouncement ? (
          <span key={lastAnnouncement.id}>{lastAnnouncement.message}</span>
        ) : null}
      </div>
    </div>
  );
}
