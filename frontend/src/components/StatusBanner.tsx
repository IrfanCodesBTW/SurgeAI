import type { DashboardState } from "../state/dashboardReducer";

interface StatusBannerProps {
  state: DashboardState;
  onRetry: () => void;
  onDismissError: () => void;
}

export function StatusBanner({
  state,
  onRetry,
  onDismissError,
}: StatusBannerProps) {
  const replay = state.snapshot?.mode === "replay";
  const reconnecting =
    state.recovering || state.connection === "reconnecting";
  const showReplay = replay;
  const showReconnect = reconnecting && !replay;
  const loadError = state.loadError;
  const commandError = state.error && !loadError ? state.error : null;

  if (!showReplay && !showReconnect && !loadError && !commandError) {
    return null;
  }

  return (
    <div className="banner-stack">
      {showReplay ? (
        <div className="banner banner-replay" role="status">
          <span className="banner-icon" aria-hidden="true">
            ▶
          </span>
          <div>
            <strong>Recorded replay</strong>
            <span>
              {" "}
              Playing a recorded log. Playback controls stay active; incident
              injection and approval decisions are disabled.
            </span>
          </div>
        </div>
      ) : null}

      {showReconnect ? (
        <div className="banner banner-warn" role="status">
          <span className="banner-icon" aria-hidden="true">
            ↻
          </span>
          <div>
            <strong>Reconnecting</strong>
            <span>
              {" "}
              Keeping the last snapshot visible. Commands are paused until the
              active run is current.
              {state.recoveryReason
                ? ` Reason: ${state.recoveryReason.replaceAll("_", " ")}.`
                : ""}
            </span>
          </div>
        </div>
      ) : null}

      {loadError ? (
        <div className="banner banner-error" role="alert">
          <span className="banner-icon" aria-hidden="true">
            !
          </span>
          <div className="banner-body">
            <strong>
              {loadError.code === "NETWORK_ERROR"
                ? "Dashboard API unavailable"
                : loadError.code === "SERVER_ERROR"
                  ? "Dashboard API error"
                  : loadError.message}
            </strong>
            <span>
              {loadError.message !== "Dashboard API unavailable" &&
              loadError.message !== "Dashboard API error" &&
              loadError.message !==
                "The dashboard API returned a server error."
                ? `${loadError.message} `
                : ""}
              {loadError.code === "NETWORK_ERROR"
                ? "Start the local FastAPI service on 127.0.0.1:8000, then retry."
                : (loadError.hint ?? "")}
              {state.snapshot ? " Showing the last snapshot." : ""}
            </span>
            <code className="error-code">{loadError.code}</code>
          </div>
          <button type="button" className="button button-small" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : null}

      {commandError ? (
        <div className="banner banner-error" role="alert">
          <span className="banner-icon" aria-hidden="true">
            !
          </span>
          <div className="banner-body">
            <strong>{commandError.message}</strong>
            <span>
              {commandError.hint ? ` ${commandError.hint}` : ""}
            </span>
            <code className="error-code">{commandError.code}</code>
          </div>
          <button
            type="button"
            className="button button-small"
            onClick={onDismissError}
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}
