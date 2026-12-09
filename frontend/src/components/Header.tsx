import { useEffect, useState } from "react";
import type { RunMode, SimulationSpeed } from "../api/types";
import type { DashboardState } from "../state/dashboardReducer";
import type { Permissions } from "../lib/permissions";
import { MODES, SCENARIOS, formatAge, formatSimClock } from "../lib/format";
import { modeAvailability, providerStatus } from "../lib/modeAvailability";

interface HeaderProps {
  state: DashboardState;
  permissions: Permissions;
  scenarioId: string;
  mode: RunMode;
  onScenarioChange: (scenarioId: string) => void;
  onModeChange: (mode: RunMode) => void;
  onStart: () => void;
  onPlay: () => void;
  onPause: () => void;
  onReset: () => void;
  onSpeed: (speed: SimulationSpeed) => void;
}

const SPEEDS: SimulationSpeed[] = [1, 5, 20];

function connectionView(state: DashboardState): {
  label: string;
  tone: "ok" | "warn" | "error" | "idle";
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
      return {
        label: state.snapshot?.run_id ? "Idle" : "Ready",
        tone: "idle",
      };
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

export function Header({
  state,
  permissions,
  scenarioId,
  mode,
  onScenarioChange,
  onModeChange,
  onStart,
  onPlay,
  onPause,
  onReset,
  onSpeed,
}: HeaderProps) {
  const [now, setNow] = useState(() => Date.now());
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

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 20_000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  return (
    <header className="dashboard-header" role="banner">
      <div className="header-top">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            RS
          </div>
          <div>
            <h1>ReliefSwarm</h1>
            <p>Flood logistics control</p>
          </div>
        </div>

        <div className="scenario-controls" role="group" aria-label="Scenario setup">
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
                <option
                  key={scenario.id}
                  value={scenario.id}
                  title={scenario.description}
                >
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

      <div className="header-bottom">
        <div className="clock-block" aria-label="Simulation clock">
          <span className="clock-value">
            {state.snapshot?.run_id
              ? formatSimClock(state.snapshot.sim_time_ms)
              : "--:--"}
          </span>
          <span className="clock-label">simulated</span>
          <span
            className={`chip chip-status chip-${connection.tone}`}
            title="Transport connection to the dashboard API"
          >
            <span className="status-dot" aria-hidden="true" />
            {connection.label}
          </span>
          <span className="chip chip-provider" title="Active reasoning provider">
            {provider.label}
            {provider.available === false ? " · unavailable" : ""}
          </span>
        </div>

        <div
          className="transport-controls"
          role="group"
          aria-label="Simulation clock controls"
        >
          <button
            type="button"
            className="button"
            onClick={onPlay}
            disabled={!permissions.play}
            aria-busy={Boolean(state.pending.play)}
            title={
              permissions.play
                ? "Resume the simulation clock"
                : (permissions.reason ?? "Playback is unavailable.")
            }
          >
            {state.pending.play ? "Playing…" : "Play"}
          </button>
          <button
            type="button"
            className="button"
            onClick={onPause}
            disabled={!permissions.pause}
            aria-busy={Boolean(state.pending.pause)}
            title={
              permissions.pause
                ? "Pause the simulation clock"
                : (permissions.reason ?? "Pause is unavailable.")
            }
          >
            {state.pending.pause ? "Pausing…" : "Pause"}
          </button>
          <button
            type="button"
            className="button"
            onClick={onReset}
            disabled={!permissions.reset}
            aria-busy={Boolean(state.pending.reset)}
            title={
              permissions.reset
                ? "Reset the run and keep scenario, seed and mode"
                : (permissions.mutationsReason ??
                  permissions.reason ??
                  "Reset is unavailable.")
            }
          >
            {state.pending.reset ? "Resetting…" : "Reset"}
          </button>

          <div className="speed-group" role="group" aria-label="Simulation speed">
            {SPEEDS.map((option) => (
              <button
                key={option}
                type="button"
                className={`button button-speed${speed === option ? " is-active" : ""}`}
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

        <div className="header-meta">
          <span className="chip chip-weather" title="Weather sample provenance">
            <span className="weather-glyph" aria-hidden="true">
              ◌
            </span>
            {weatherView(state, now)}
          </span>
          <span className="chip chip-scenario" title="Active scenario">
            {state.snapshot?.scenario_id ?? "No run"}
            {activeMode ? ` · ${MODES.find((item) => item.id === activeMode)?.shortLabel ?? activeMode}` : ""}
          </span>
        </div>
      </div>
    </header>
  );
}
