import { useEffect, useMemo, useRef, useState } from "react";
import type { EdgeRef, RunMode, SimulationSpeed } from "../api/types";
import type { DashboardState } from "../state/dashboardReducer";
import type { Permissions } from "../lib/permissions";
import type { RoadRecord } from "../lib/roads";
import { searchRoads } from "../lib/roads";
import { MODES, SCENARIOS, formatAge, formatSimClock } from "../lib/format";
import { modeAvailability, providerStatus } from "../lib/modeAvailability";
import { Segmented, StatusChip, type Tone } from "./ui/primitives";
import { ProvenancePanel } from "./ProvenancePanel";

export type MapView = "live" | "risk" | "routes";

interface HeaderProps {
  state: DashboardState;
  permissions: Permissions;
  scenarioId: string;
  mode: RunMode;
  roads: RoadRecord[];
  mapView: MapView;
  compact: boolean;
  onScenarioChange: (scenarioId: string) => void;
  onModeChange: (mode: RunMode) => void;
  onMapViewChange: (view: MapView) => void;
  onToggleCompact: () => void;
  onStart: () => void;
  onPlay: () => void;
  onPause: () => void;
  onReset: () => void;
  onSpeed: (speed: SimulationSpeed) => void;
  onSearchRoad: (edge: EdgeRef) => void;
  onSearchVehicle: (vehicleId: string) => void;
  onSearchCamp: (campId: string) => void;
}

const SPEEDS: SimulationSpeed[] = [1, 5, 20];

function connectionView(state: DashboardState): {
  label: string;
  tone: Tone;
} {
  if (state.loading) {
    return { label: "Loading", tone: "idle" };
  }
  if (state.loadError) {
    return { label: "API offline", tone: "error" };
  }
  switch (state.connection) {
    case "live":
      return { label: "Connected", tone: "ok" };
    case "connecting":
      return { label: "Connecting", tone: "warn" };
    case "reconnecting":
      return { label: "Reconnecting", tone: "warn" };
    case "offline":
      return { label: "Offline", tone: "error" };
    default:
      return { label: state.snapshot?.run_id ? "Idle" : "Ready", tone: "idle" };
  }
}

function weatherView(state: DashboardState, now: number): string {
  const weather = state.snapshot?.weather;
  if (!weather) {
    return "Weather pending";
  }
  const source = weather.source === "live" ? "live" : (weather.source ?? "source unknown");
  const parts = [source];
  if (weather.precipitation_mm !== null && weather.precipitation_mm !== undefined) {
    parts.push(`${weather.precipitation_mm} mm`);
  }
  if (weather.observed_at) {
    parts.push(formatAge(weather.observed_at, now));
  }
  return parts.join(" · ");
}

function minuteBars(state: DashboardState): { values: number[]; labels: string[] } {
  const current = state.snapshot?.sim_time_ms ?? 0;
  const bucketMs = 60_000;
  const buckets = 18;
  const last = Math.floor(current / bucketMs);
  const values = Array.from({ length: buckets }, () => 0);
  for (const decision of state.decisions) {
    const index = buckets - 1 - (last - Math.floor((decision.sim_time_ms ?? 0) / bucketMs));
    if (index >= 0 && index < buckets) {
      values[index] = (values[index] ?? 0) + 1;
    }
  }
  const labels = values.map((_, index) => {
    const minute = last - (buckets - 1 - index);
    return `${Math.max(0, minute)} min`;
  });
  return { values, labels };
}

function modeShort(id: RunMode | null): string {
  if (!id) {
    return "No run";
  }
  return MODES.find((item) => item.id === id)?.shortLabel ?? id;
}

export function Header({
  state,
  permissions,
  scenarioId,
  mode,
  roads,
  mapView,
  compact,
  onScenarioChange,
  onModeChange,
  onMapViewChange,
  onToggleCompact,
  onStart,
  onPlay,
  onPause,
  onReset,
  onSpeed,
  onSearchRoad,
  onSearchVehicle,
  onSearchCamp,
}: HeaderProps) {
  const [now, setNow] = useState(() => Date.now());
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const connection = connectionView(state);
  const provider = providerStatus(state.snapshot, state.snapshot?.mode ?? mode);
  const activeMode = state.snapshot?.mode ?? mode;
  const speed = state.snapshot?.speed ?? 1;
  const starting = Boolean(state.pending.start);
  const selectedAvailability = modeAvailability(state.snapshot, mode);
  const startDisabled = !permissions.start || !selectedAvailability.available;
  const startTitle = !permissions.start
    ? (permissions.reason ??
      "Start is unavailable until the dashboard API snapshot is ready.")
    : !selectedAvailability.available
      ? (selectedAvailability.reason ?? "This mode is unavailable.")
      : "Start the selected scenario and mode";
  const running = state.snapshot?.status === "running";
  const bars = useMemo(() => minuteBars(state), [state]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === "") {
      return [];
    }
    const matches: Array<{
      key: string;
      label: string;
      detail: string;
      run: () => void;
    }> = [];
    for (const road of searchRoads(roads, query, 4)) {
      matches.push({
        key: `road-${road.key}`,
        label: road.name,
        detail: `${road.edge[0]}→${road.edge[1]} · key ${road.edge[2]}${road.bridge ? " · bridge" : ""}`,
        run: () => {
          onSearchRoad(road.edge);
        },
      });
    }
    for (const vehicle of state.snapshot?.vehicles ?? []) {
      if (
        vehicle.vehicle_id.toLowerCase().includes(needle) &&
        matches.length < 7
      ) {
        matches.push({
          key: `vehicle-${vehicle.vehicle_id}`,
          label: vehicle.vehicle_id,
          detail: `Truck · ${vehicle.status ?? "unknown"}`,
          run: () => {
            onSearchVehicle(vehicle.vehicle_id);
          },
        });
      }
    }
    for (const camp of state.snapshot?.camps ?? []) {
      const name = camp.name ?? "";
      if (
        (camp.camp_id.toLowerCase().includes(needle) ||
          name.toLowerCase().includes(needle)) &&
        matches.length < 8
      ) {
        matches.push({
          key: `camp-${camp.camp_id}`,
          label: name || camp.camp_id,
          detail: `Camp · ${camp.camp_id}`,
          run: () => {
            onSearchCamp(camp.camp_id);
          },
        });
      }
    }
    return matches.slice(0, 8);
  }, [query, roads, state.snapshot?.vehicles, state.snapshot?.camps, onSearchRoad, onSearchVehicle, onSearchCamp]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 20_000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (
        searchRef.current &&
        event.target instanceof Node &&
        !searchRef.current.contains(event.target)
      ) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, []);

  const liveTone: Tone = state.snapshot?.mode === "replay"
    ? "info"
    : connection.tone;
  const liveLabel =
    state.snapshot?.mode === "replay"
      ? "Recorded"
      : connection.label;

  return (
    <header className="dashboard-header" role="banner">
      <div className="brand-card floating-card">
        <div className="brand-row">
          <div className="brand-lockup">
            <div className="brand-mark" aria-hidden="true">
              SA
            </div>
            <div className="brand-copy">
              <h1>Surge AI</h1>
              <p>Flood logistics control</p>
            </div>
          </div>

          <span className="region-pill" title="Active operating region">
            <span className="region-pin" aria-hidden="true" />
            Hyderabad
            <span className="region-sub">Flood response</span>
          </span>

          <div className="map-search" ref={searchRef}>
            <span className="map-search-icon" aria-hidden="true">
              ⌕
            </span>
            <input
              className="map-search-input"
              type="search"
              value={query}
              placeholder="Search camp, truck or road"
              aria-label="Search camp, truck or road"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setQuery(event.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => {
                setSearchOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && results[0]) {
                  event.preventDefault();
                  results[0].run();
                  setSearchOpen(false);
                  setQuery("");
                }
                if (event.key === "Escape") {
                  setSearchOpen(false);
                  setQuery("");
                }
              }}
            />
            {searchOpen && results.length > 0 ? (
              <ul className="map-search-results" role="listbox" aria-label="Search results">
                {results.map((result) => (
                  <li key={result.key}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        result.run();
                        setSearchOpen(false);
                        setQuery("");
                      }}
                    >
                      <span>{result.label}</span>
                      <small>{result.detail}</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <button
            type="button"
            className="collapse-toggle"
            aria-pressed={compact}
            onClick={onToggleCompact}
            title={compact ? "Expand the floating panels" : "Compact the floating panels"}
          >
            <span aria-hidden="true">{compact ? "▢" : "▣"}</span>
            <span className="sr-only">
              {compact ? "Expand panels" : "Compact panels"}
            </span>
          </button>
        </div>

        <div className="scenario-row">
          <label className="field">
            <span className="field-label">Scenario</span>
            <select
              className="control-select scenario-select"
              value={scenarioId}
              disabled={starting}
              onChange={(event) => {
                onScenarioChange(event.target.value);
              }}
            >
              {SCENARIOS.map((scenario) => (
                <option key={scenario.id} value={scenario.id} title={scenario.description}>
                  {scenario.id} — {scenario.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">Mode</span>
            <select
              className="control-select mode-select"
              value={mode}
              disabled={starting}
              onChange={(event) => {
                onModeChange(event.target.value as RunMode);
              }}
            >
              {MODES.map((option) => {
                const availability = modeAvailability(state.snapshot, option.id);
                return (
                  <option
                    key={option.id}
                    value={option.id}
                    disabled={!availability.available}
                    title={availability.reason ?? option.description}
                  >
                    {option.label}
                    {availability.available ? "" : " (unavailable)"}
                  </option>
                );
              })}
            </select>
          </label>

          <span className="scenario-hint" title="Active run">
            {state.snapshot?.run_id
              ? `${state.snapshot.scenario_id} · ${modeShort(activeMode)}`
              : "Awaiting start"}
          </span>

          <button
            type="button"
            className="button button-primary start-button"
            onClick={onStart}
            disabled={startDisabled}
            aria-busy={starting}
            title={startTitle}
          >
            {starting ? "Starting…" : "Start"}
          </button>
        </div>
      </div>

      <div className="topbar-card">
        <div className="topbar-row">
          <Segmented
            options={[
              { id: "live", label: "Live", title: "Trucks, camps and suppliers" },
              { id: "risk", label: "Risk", title: "Weather risk and hazard layers" },
              { id: "routes", label: "Routes", title: "Active, previous and blocked routes" },
            ]}
            value={mapView}
            onChange={onMapViewChange}
            label="Map layers"
            className="view-tabs"
          />
          <StatusChip
            label={liveLabel}
            tone={liveTone}
            detail={
              state.snapshot?.mode && state.snapshot.mode !== "replay"
                ? provider.label.replace(/^Live /, "")
                : undefined
            }
          />
        </div>
        <div className="topbar-meta">
          <span className="weather-note" title="Weather sample provenance">
            <span aria-hidden="true">◌</span> {weatherView(state, now)}
          </span>
          <ProvenancePanel state={state} />
        </div>
      </div>

      <div
        className="dock floating-card"
        role="group"
        aria-label="Simulation clock controls"
      >
        <div className="dock-transport">
          <button
            type="button"
            className={`dock-play${running ? " is-running" : ""}`}
            onClick={running ? onPause : onPlay}
            disabled={running ? !permissions.pause : !permissions.play}
            aria-busy={running ? Boolean(state.pending.pause) : Boolean(state.pending.play)}
            title={
              running
                ? (permissions.pause ? "Pause the simulation clock" : (permissions.reason ?? "Pause is unavailable."))
                : (permissions.play ? "Resume the simulation clock" : (permissions.reason ?? "Playback is unavailable."))
            }
          >
            <span aria-hidden="true">{running ? "❚❚" : "▶"}</span>
            <span className="sr-only">{running ? "Pause" : "Play"}</span>
          </button>

          <div className="dock-controls">
            <div className="dock-controls-row">
              <button
                type="button"
                className="button button-small"
                onClick={onReset}
                disabled={!permissions.reset}
                aria-busy={Boolean(state.pending.reset)}
                title={
                  permissions.reset
                    ? "Reset the run and keep scenario, seed and mode"
                    : (permissions.mutationsReason ?? permissions.reason ?? "Reset is unavailable.")
                }
              >
                {state.pending.reset ? "Resetting…" : "Reset"}
              </button>
              <div className="speed-group" role="group" aria-label="Simulation speed">
                {SPEEDS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`speed-pill${speed === option ? " is-active" : ""}`}
                    onClick={() => {
                      onSpeed(option);
                    }}
                    disabled={!permissions.speed}
                    aria-pressed={speed === option}
                    title={
                      permissions.speed
                        ? `Set simulation speed to ${option}×`
                        : (permissions.reason ?? "Speed is unavailable.")
                    }
                  >
                    {option}×
                  </button>
                ))}
              </div>
            </div>
            <div className="decision-spark" aria-hidden="true">
              {bars.values.map((value, index) => (
                <span
                  key={`${index}-${bars.labels[index]}`}
                  className={`spark-bar${index === bars.values.length - 1 ? " is-current" : ""}${
                    value > 0 ? " has-events" : ""
                  }`}
                  style={{ height: 4 + Math.min(18, value * 4) }}
                  title={`${bars.labels[index]} · ${value} decisions`}
                />
              ))}
            </div>
            <span className="spark-label">Decision rhythm · per simulated minute</span>
          </div>

          <div className="dock-clock">
            <strong className="dock-time">
              {state.snapshot?.run_id
                ? formatSimClock(state.snapshot.sim_time_ms)
                : "--:--"}
            </strong>
            <span className="dock-clock-label">simulated</span>
          </div>
        </div>
      </div>
    </header>
  );
}
