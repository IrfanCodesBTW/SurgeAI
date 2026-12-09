import type { RunMode, RunStatus } from "../api/types";

export type CommandKey =
  | "start"
  | "play"
  | "pause"
  | "speed"
  | "reset"
  | "flood"
  | "demand"
  | "approval";

export interface PermissionInput {
  mode: RunMode | null;
  scenarioId: string | null;
  runActive: boolean;
  status: RunStatus | null;
  apiReady: boolean;
  recovering: boolean;
  pending: Partial<Record<CommandKey, boolean>>;
}

export interface Permissions {
  start: boolean;
  play: boolean;
  pause: boolean;
  reset: boolean;
  speed: boolean;
  flood: boolean;
  addDemand: boolean;
  approve: boolean;
  reject: boolean;
  readOnly: boolean;
  reason: string | null;
  mutationsReason: string | null;
}

const REPLAY_REASON =
  "Recorded replay is read-only. Playback controls only; incident and approval actions are disabled.";

/**
 * Command permission matrix shared by controls, the road picker and approval
 * cards. Replay permits play, pause and speed only. Every command is blocked
 * during snapshot recovery and while the same command is pending.
 */
export function computePermissions(input: PermissionInput): Permissions {
  const {
    mode,
    scenarioId,
    runActive,
    status,
    apiReady,
    recovering,
    pending,
  } = input;
  const replay = mode === "replay";
  const interactive =
    mode === "live_groq" ||
    mode === "live_deepseek" ||
    mode === "live_gemini" ||
    mode === "offline_sim";
  const ready = apiReady && !recovering;
  const notCompleted = status !== "completed";
  const canPlay =
    ready && runActive && notCompleted && status !== "running" && !pending.play;
  const canPause =
    ready && runActive && notCompleted && status === "running" && !pending.pause;
  const canSpeed = ready && runActive && notCompleted && !pending.speed;

  return {
    start: ready && !pending.start,
    play: canPlay,
    pause: canPause,
    reset: ready && runActive && interactive && !pending.reset,
    speed: canSpeed,
    flood: ready && runActive && interactive && notCompleted && !pending.flood,
    addDemand:
      ready &&
      runActive &&
      interactive &&
      notCompleted &&
      scenarioId === "S2" &&
      !pending.demand,
    approve:
      ready &&
      runActive &&
      interactive &&
      notCompleted &&
      !pending.approval,
    reject:
      ready &&
      runActive &&
      interactive &&
      notCompleted &&
      !pending.approval,
    readOnly: replay,
    reason: replay
      ? REPLAY_REASON
      : recovering
        ? "Recovering the latest run snapshot. Commands resume when state is current."
        : !apiReady
          ? "Waiting for the dashboard API before commands are available."
          : null,
    mutationsReason: replay
      ? REPLAY_REASON
      : recovering
        ? "Commands are paused during snapshot recovery."
        : !interactive
          ? "Incident and approval actions require an interactive run mode."
          : null,
  };
}
