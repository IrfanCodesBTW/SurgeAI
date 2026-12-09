import { useEffect, useMemo, useState } from "react";
import type { EdgeRef, Snapshot } from "../api/types";
import type { DashboardState } from "../state/dashboardReducer";
import type { Permissions } from "../lib/permissions";
import type { RoadIndex, RoadStatus } from "../lib/roads";
import {
  formatEdge,
  formatEta,
  formatItems,
  formatPriority,
  scenarioLabel,
} from "../lib/format";
import { edgeKey } from "../lib/edges";
import {
  roadLabel,
  roadStates as deriveRoadStates,
  uniqueEdges,
} from "../lib/roads";
import { MapView } from "./MapView";
import { RoadPicker } from "./RoadPicker";

interface MapPanelProps {
  state: DashboardState;
  permissions: Permissions;
  roads: RoadIndex;
  roadsLoading: boolean;
  roadsError: string | null;
  onRetryRoads: () => void;
  onSelectEdge: (edge: EdgeRef | null) => void;
  onFloodEdge: (edge: EdgeRef) => void;
}

const LEGEND: Array<{ status: RoadStatus; label: string }> = [
  { status: "open", label: "Open" },
  { status: "caution", label: "Caution" },
  { status: "risk", label: "High risk" },
  { status: "blocked", label: "Blocked" },
  { status: "active", label: "New route" },
  { status: "previous", label: "Previous route" },
];

function vehicleText(snapshot: Snapshot | null): string[] {
  return (snapshot?.vehicles ?? []).map(
    (vehicle) =>
      `${vehicle.vehicle_id} · ${vehicle.status ?? "unknown"}${
        vehicle.edge
          ? ` · edge ${formatEdge(vehicle.edge)} · ${Math.round((vehicle.offset_mm ?? 0) / 1000)} m`
          : vehicle.node_id !== null && vehicle.node_id !== undefined
            ? ` · node ${vehicle.node_id}`
            : ""
      }${Object.keys(vehicle.cargo ?? {}).length > 0 ? ` · cargo ${formatItems(vehicle.cargo)}` : ""}`,
  );
}

function activeRouteText(snapshot: Snapshot | null): string[] {
  return (snapshot?.routes ?? [])
    .filter((route) => route.status === "active")
    .map(
      (route) =>
        `${route.vehicle_id ?? "Vehicle"} · ${route.edges?.length ?? 0} keyed edges · ETA ${formatEta(route.eta_ms)}`,
    );
}

function MapDetails({
  snapshot,
  selectedEdge,
  selectedStatus,
  attribution,
}: {
  snapshot: Snapshot | null;
  selectedEdge: EdgeRef | null;
  selectedStatus: RoadStatus | null;
  attribution: string[];
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const vehicles = vehicleText(snapshot);
  const routes = activeRouteText(snapshot);

  return (
    <div className="map-details">
      <button
        type="button"
        className="button button-small"
        aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value);
        }}
      >
        Map list
      </button>
      {open ? (
        <div className="map-details-popover" role="region" aria-label="Map data list">
          <h3>Map data list</h3>
          <p className="map-details-hint">
            Equivalent text for the map layers. Use the road picker to change the
            selected directed edge.
          </p>
          <h4>Selected edge</h4>
          <p>
            {selectedEdge ? formatEdge(selectedEdge) : "None"}
            {selectedStatus ? ` · ${selectedStatus}` : ""}
          </p>
          <h4>Vehicles</h4>
          {vehicles.length > 0 ? (
            <ul>
              {vehicles.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <p>No vehicles in the current snapshot.</p>
          )}
          <h4>Active routes</h4>
          {routes.length > 0 ? (
            <ul>
              {routes.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <p>No active routes.</p>
          )}
          <h4>Camps</h4>
          {(snapshot?.camps ?? []).length > 0 ? (
            <ul>
              {(snapshot?.camps ?? []).map((camp) => (
                <li key={camp.camp_id}>
                  {camp.camp_id} · {camp.name ?? "Camp"} ·{" "}
                  {formatPriority(camp.priority)} · demand {formatItems(camp.demand)}
                </li>
              ))}
            </ul>
          ) : (
            <p>No camps.</p>
          )}
          <h4>Attribution</h4>
          <p>
            {attribution.length > 0
              ? attribution.join(" · ")
              : "Road data © OpenStreetMap contributors"}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function MapPanel({
  state,
  permissions,
  roads,
  roadsLoading,
  roadsError,
  onRetryRoads,
  onSelectEdge,
  onFloodEdge,
}: MapPanelProps) {
  const snapshot = state.snapshot;
  const roadSummary = useMemo(
    () => deriveRoadStates(snapshot),
    [snapshot?.hazards, snapshot?.routes],
  );

  const selectedEdge = state.selectedEdge;
  const selectedKey = selectedEdge ? edgeKey(selectedEdge) : null;
  const selectedRoad = selectedKey ? (roads.byKey.get(selectedKey) ?? null) : null;
  const selectedStatus = selectedKey
    ? (roadSummary.states.get(selectedKey) ?? "open")
    : null;

  const suggestedEdges = useMemo(
    () =>
      uniqueEdges([
        ...roadSummary.activeRouteEdges,
        ...roadSummary.blockedEdges,
        ...roadSummary.previousRouteEdges,
      ]),
    [roadSummary],
  );

  const fallbackEdges = useMemo(
    () =>
      uniqueEdges([
        ...(selectedEdge ? [selectedEdge] : []),
        ...roadSummary.blockedEdges,
        ...roadSummary.activeRouteEdges,
        ...(snapshot?.routes ?? []).flatMap((route) => route.edges ?? []),
      ]),
    [selectedEdge, roadSummary, snapshot?.routes],
  );

  const floodDisabled =
    !permissions.flood || !selectedEdge || Boolean(state.pending.flood);
  const floodTitle = !selectedEdge
    ? "Select a directed road edge first"
    : !permissions.flood
      ? (permissions.mutationsReason ??
        permissions.reason ??
        "Flooding is unavailable.")
      : `Commit a flood on ${selectedRoad ? roadLabel(selectedRoad) : formatEdge(selectedEdge)}`;

  const activeRoutes = snapshot?.routes.filter(
    (route) => route.status === "active",
  ).length;
  const blockedCount = roadSummary.blockedEdges.length;
  const result = state.floodResult;

  return (
    <section
      id="map-panel"
      className="map-panel"
      aria-labelledby="map-heading"
      data-stale={
        state.recovering || state.connection === "reconnecting" || undefined
      }
    >
      <div className="map-region">
        <div className="map-heading">
          <div>
            <h2 id="map-heading">Road network</h2>
            <p>
              {snapshot?.run_id
                ? `${scenarioLabel(snapshot.scenario_id)} · ${roads.roads.length.toLocaleString("en-IN")} local edges`
                : `${roads.roads.length.toLocaleString("en-IN")} local edges · no active run`}
            </p>
          </div>
          <div className="map-summary-chips">
            <span className="chip chip-mini">
              {blockedCount} blocked
            </span>
            <span className="chip chip-mini">{activeRoutes} active route</span>
            {roadsLoading ? <span className="chip chip-mini">Loading geometry</span> : null}
          </div>
        </div>

        <div className="map-canvas-wrap">
          <MapView
            index={roads}
            states={roadSummary.states}
            blockedEdges={roadSummary.blockedEdges}
            activeRouteEdges={roadSummary.activeRouteEdges}
            snapshot={snapshot}
            selectedEdge={selectedEdge}
            onSelectEdge={onSelectEdge}
          />

          <div className="map-overlay map-overlay-top" aria-hidden="true">
            <span className="overlay-kicker">Relief corridor</span>
            <strong>
              {blockedCount > 0
                ? `${blockedCount} blocked ${blockedCount === 1 ? "edge" : "edges"}`
                : "Roads open"}
            </strong>
            <span>
              {snapshot?.scenario_id === "S2"
                ? "Relay bridge exercise"
                : "Local vector layer"}
            </span>
          </div>

          {roadsLoading && roads.roads.length === 0 ? (
            <div className="map-fallback">
              <span className="spinner" aria-hidden="true" />
              <strong>Loading local road geometry</strong>
              <p>Reading the attributed GeoJSON layer from the dashboard API.</p>
            </div>
          ) : null}

          {roadsError && roads.roads.length === 0 ? (
            <div className="map-fallback map-fallback-error">
              <strong>Road layer unavailable</strong>
              <p>{roadsError}</p>
              <p>The road picker and decision feed remain usable.</p>
              <button type="button" className="button button-small" onClick={onRetryRoads}>
                Retry map
              </button>
            </div>
          ) : null}

          {!snapshot?.run_id && !roadsLoading && !(roadsError && roads.roads.length === 0) ? (
            <div className="map-overlay map-overlay-empty">
              <strong>No active run</strong>
              <span>Start S2 Flood the bridge to show the truck and route.</span>
            </div>
          ) : null}
        </div>
      </div>

      <div className="map-controls">
        <div className="flood-row">
          <RoadPicker
            roads={roads.roads}
            selectedEdge={selectedEdge}
            selectedRoad={selectedRoad}
            selectedStatus={selectedStatus}
            suggestedEdges={suggestedEdges}
            fallbackEdges={fallbackEdges}
            onSelect={onSelectEdge}
          />

          <div className="flood-action">
            <button
              type="button"
              className="button button-danger flood-button"
              disabled={floodDisabled}
              aria-busy={Boolean(state.pending.flood)}
              onClick={() => {
                if (selectedEdge) {
                  onFloodEdge(selectedEdge);
                }
              }}
              title={floodTitle}
            >
              {state.pending.flood ? "Flooding…" : "Flood this road"}
            </button>
            <span className="flood-target">
              {selectedEdge
                ? `Target ${formatEdge(selectedEdge)}${selectedRoad?.bridge ? " · bridge" : ""}`
                : "Select one visible directed edge"}
            </span>
          </div>
        </div>

        <div className="map-controls-bottom">
          <ul className="map-legend" aria-label="Map legend">
            {LEGEND.map((item) => (
              <li key={item.status}>
                <span
                  className={`legend-swatch legend-${item.status}`}
                  aria-hidden="true"
                />
                {item.label}
              </li>
            ))}
          </ul>
          <span className="map-attribution">
            Road data{" "}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
            >
              © OpenStreetMap contributors
            </a>
            {" · "}local vector layer, no remote tiles
          </span>
          <MapDetails
            snapshot={snapshot}
            selectedEdge={selectedEdge}
            selectedStatus={selectedStatus}
            attribution={roads.attribution}
          />
        </div>

        {result ? (
          <p
            className={`flood-result${result.accepted ? " is-accepted" : " is-rejected"}`}
            role="status"
          >
            <strong>{result.accepted ? "Accepted" : "Not accepted"}</strong>
            {" · "}
            {formatEdge(result.edge)}
            {" · "}
            {result.message}
            {result.acceptedSeq !== undefined ? (
              <span className="flood-seq"> · receipt seq {result.acceptedSeq}</span>
            ) : null}
            {state.error && !result.accepted ? (
              <code className="error-code"> {state.error.code}</code>
            ) : null}
          </p>
        ) : null}
      </div>
    </section>
  );
}
