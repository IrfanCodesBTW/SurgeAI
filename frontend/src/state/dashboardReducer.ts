import type {
  ApiErrorInfo,
  ConnectionState,
  Decision,
  EdgeRef,
  EventEnvelope,
  MetricsPayload,
  Snapshot,
} from "../api/types";
import type { CommandKey } from "../lib/permissions";
import { formatEdge } from "../lib/format";
import { parseEdge } from "../lib/edges";

export type AnnouncementTone = "info" | "success" | "warn" | "error";

export interface Announcement {
  id: number;
  message: string;
  tone: AnnouncementTone;
}

export interface PendingCommand {
  label: string;
  key: string;
  startedAt: number;
}

export interface FloodResult {
  edge: EdgeRef;
  accepted: boolean;
  message: string;
  acceptedSeq?: number;
  at: number;
}

export interface DashboardState {
  snapshot: Snapshot | null;
  snapshotLoaded: boolean;
  loading: boolean;
  loadError: ApiErrorInfo | null;
  connection: ConnectionState;
  recovering: boolean;
  recoveryReason: string | null;
  decisions: Decision[];
  decisionsError: ApiErrorInfo | null;
  metrics: MetricsPayload | null;
  metricsError: ApiErrorInfo | null;
  selectedEdge: EdgeRef | null;
  floodResult: FloodResult | null;
  pending: Partial<Record<CommandKey, PendingCommand>>;
  error: ApiErrorInfo | null;
  announcements: Announcement[];
  announcementSeq: number;
  domainRevision: number;
  medicalDemandRunId: string | null;
  snapshotReceivedAt: number | null;
  lastHeartbeatAt: number | null;
  ignoredEventCount: number;
}

export type DashboardAction =
  | { type: "snapshot_requested"; at: number }
  | { type: "snapshot_loaded"; snapshot: Snapshot; at: number }
  | { type: "snapshot_failed"; error: ApiErrorInfo; at: number }
  | { type: "stream_status"; connection: ConnectionState }
  | { type: "stream_heartbeat"; at: number }
  | { type: "snapshot_required"; reason: string; at: number }
  | { type: "stream_event"; event: EventEnvelope; at: number }
  | { type: "decisions_loaded"; runId: string; items: Decision[] }
  | { type: "decisions_failed"; error: ApiErrorInfo }
  | { type: "metrics_loaded"; payload: MetricsPayload }
  | { type: "metrics_failed"; error: ApiErrorInfo }
  | { type: "select_edge"; edge: EdgeRef | null }
  | {
      type: "command_started";
      command: CommandKey;
      label: string;
      key: string;
      at: number;
    }
  | { type: "command_finished"; command: CommandKey }
  | { type: "command_succeeded"; message: string; at: number }
  | {
      type: "command_failed";
      error: ApiErrorInfo;
      command?: CommandKey;
      at: number;
    }
  | { type: "flood_result"; result: FloodResult }
  | { type: "medical_demand_accepted"; runId: string }
  | { type: "announcement"; message: string; tone?: AnnouncementTone }
  | { type: "error_dismissed" };

export const initialDashboardState: DashboardState = {
  snapshot: null,
  snapshotLoaded: false,
  loading: true,
  loadError: null,
  connection: "idle",
  recovering: false,
  recoveryReason: null,
  decisions: [],
  decisionsError: null,
  metrics: null,
  metricsError: null,
  selectedEdge: null,
  floodResult: null,
  pending: {},
  error: null,
  announcements: [],
  announcementSeq: 0,
  domainRevision: 0,
  medicalDemandRunId: null,
  snapshotReceivedAt: null,
  lastHeartbeatAt: null,
  ignoredEventCount: 0,
};

function announce(
  state: DashboardState,
  message: string,
  tone: AnnouncementTone = "info",
): Pick<DashboardState, "announcements" | "announcementSeq"> {
  const id = state.announcementSeq + 1;
  return {
    announcements: [...state.announcements, { id, message, tone }].slice(-8),
    announcementSeq: id,
  };
}

function eventAnnouncement(event: EventEnvelope): {
  message: string;
  tone: AnnouncementTone;
} | null {
  const payload = event.payload ?? {};
  const stringValue = (key: string): string | null =>
    typeof payload[key] === "string" ? (payload[key] as string) : null;
  const edge = formatEdge(parseEdge(payload.edge));

  switch (event.type) {
    case "RoadBlocked":
      return { message: `Road ${edge} blocked`, tone: "warn" };
    case "RoadCleared":
      return { message: `Road ${edge} reopened`, tone: "success" };
    case "RoutePlanned":
      return stringValue("route_id")
        ? { message: "Replacement route planned", tone: "success" }
        : { message: "No safe route; delivery held", tone: "warn" };
    case "PlanRevised":
      return {
        message:
          typeof payload.revision === "number"
            ? `Plan revised to revision ${payload.revision}`
            : "Plan revised",
        tone: "info",
      };
    case "ApprovalRequested":
      return { message: "Approval required", tone: "warn" };
    case "OrderApproved":
      return { message: "Order approved", tone: "success" };
    case "OrderRejected":
      return { message: "Order rejected", tone: "info" };
    case "DeliveryCompleted":
      return {
        message: `Delivery completed${stringValue("camp_id") ? ` at ${stringValue("camp_id")}` : ""}`,
        tone: "success",
      };
    case "DeliveryHeld":
      return { message: "Delivery held", tone: "warn" };
    case "VehicleBreakdown":
      return {
        message: `Vehicle ${stringValue("vehicle_id") ?? ""} broke down`.replace(
          "  ",
          " ",
        ),
        tone: "error",
      };
    case "StockOut":
      return { message: "Supplier stockout recorded", tone: "warn" };
    case "DemandUpdated":
      return {
        message: `Demand updated${stringValue("camp_id") ? ` for ${stringValue("camp_id")}` : ""}`,
        tone: "info",
      };
    case "VehicleRepairRequested":
      return { message: "Vehicle repair requested", tone: "info" };
    default:
      return null;
  }
}

export function dashboardReducer(
  state: DashboardState,
  action: DashboardAction,
): DashboardState {
  switch (action.type) {
    case "snapshot_requested":
      return {
        ...state,
        loading: state.snapshotLoaded ? false : true,
        recovering: true,
        connection: "reconnecting",
        recoveryReason: state.recoveryReason ?? "refreshing snapshot",
      };

    case "snapshot_loaded": {
      const previousRun = state.snapshot?.run_id ?? null;
      const nextRun = action.snapshot.run_id;
      const runChanged = previousRun !== nextRun;
      if (
        !runChanged &&
        state.snapshot !== null &&
        action.snapshot.last_seq < state.snapshot.last_seq
      ) {
        return state;
      }
      const resetRun = runChanged;
      return {
        ...state,
        snapshot: action.snapshot,
        snapshotLoaded: true,
        loading: false,
        loadError: null,
        recovering: false,
        recoveryReason: null,
        connection:
          nextRun === null
            ? "idle"
            : state.connection === "offline"
              ? "connecting"
              : state.connection,
        decisions: resetRun ? [] : state.decisions,
        decisionsError: null,
        metrics:
          resetRun || nextRun === null ? null : state.metrics,
        metricsError: null,
        selectedEdge: resetRun ? null : state.selectedEdge,
        floodResult: resetRun ? null : state.floodResult,
        error: resetRun ? null : state.error,
        snapshotReceivedAt: action.at,
        ignoredEventCount: resetRun ? 0 : state.ignoredEventCount,
      };
    }

    case "snapshot_failed":
      return {
        ...state,
        loading: false,
        loadError: action.error,
        recovering: false,
        connection: "offline",
        ...announce(state, action.error.message, "error"),
      };

    case "stream_status":
      return {
        ...state,
        connection: action.connection,
        recovering:
          action.connection === "reconnecting"
            ? true
            : action.connection === "live"
              ? false
              : state.recovering,
        recoveryReason:
          action.connection === "live" ? null : state.recoveryReason,
      };

    case "stream_heartbeat":
      return { ...state, lastHeartbeatAt: action.at };

    case "snapshot_required":
      return {
        ...state,
        connection: "reconnecting",
        recovering: true,
        recoveryReason: action.reason,
        ...announce(
          state,
          action.reason === "run_changed"
            ? "The active run changed. Reloading the snapshot."
            : "Event history gap detected. Reloading the snapshot.",
          "warn",
        ),
      };

    case "stream_event": {
      const currentRun = state.snapshot?.run_id ?? null;
      const { event } = action;
      if (currentRun === null) {
        return state;
      }
      if (event.run_id !== currentRun) {
        // Events from a superseded run must never mutate the newly bound run.
        return { ...state, ignoredEventCount: state.ignoredEventCount + 1 };
      }
      const cursor = state.snapshot?.last_seq ?? 0;
      if (event.seq <= cursor) {
        // Duplicate or older sequence, including EventSource replays.
        return state;
      }

      const nextSnapshot: Snapshot = {
        ...state.snapshot!,
        last_seq: event.seq,
        sim_time_ms: Math.max(
          state.snapshot?.sim_time_ms ?? 0,
          event.sim_time_ms,
        ),
      };

      if (event.schema_version !== 1) {
        return {
          ...state,
          snapshot: nextSnapshot,
          ...announce(
            state,
            `Ignored event ${event.seq} with unsupported schema version ${event.schema_version}.`,
            "warn",
          ),
        };
      }

      const announcement = eventAnnouncement(event);
      const nextState: DashboardState = {
        ...state,
        snapshot: nextSnapshot,
        domainRevision:
          state.domainRevision + (event.type === "SimulationTick" ? 0 : 1),
      };
      return announcement
        ? { ...nextState, ...announce(nextState, announcement.message, announcement.tone) }
        : nextState;
    }

    case "decisions_loaded": {
      if (action.runId !== (state.snapshot?.run_id ?? null)) {
        return state;
      }
      const seen = new Set<string>();
      const merged: Decision[] = [];
      for (const decision of action.items) {
        if (seen.has(decision.decision_id)) {
          continue;
        }
        seen.add(decision.decision_id);
        merged.push(decision);
      }
      merged.sort(
        (a, b) =>
          (a.sim_time_ms ?? 0) - (b.sim_time_ms ?? 0) ||
          a.decision_id.localeCompare(b.decision_id),
      );
      return { ...state, decisions: merged, decisionsError: null };
    }

    case "decisions_failed":
      return { ...state, decisionsError: action.error };

    case "metrics_loaded":
      if (action.payload.run_id !== (state.snapshot?.run_id ?? null)) {
        return state;
      }
      return { ...state, metrics: action.payload, metricsError: null };

    case "metrics_failed":
      return { ...state, metricsError: action.error };

    case "select_edge":
      return { ...state, selectedEdge: action.edge };

    case "command_started":
      return {
        ...state,
        pending: {
          ...state.pending,
          [action.command]: {
            label: action.label,
            key: action.key,
            startedAt: action.at,
          },
        },
        error: null,
      };

    case "command_finished": {
      const pending = { ...state.pending };
      delete pending[action.command];
      return { ...state, pending };
    }

    case "command_succeeded":
      return {
        ...state,
        error: null,
        ...announce(state, action.message, "success"),
      };

    case "command_failed": {
      const pending = { ...state.pending };
      if (action.command) {
        delete pending[action.command];
      }
      return {
        ...state,
        pending,
        error: action.error,
        ...announce(state, action.error.message, "error"),
      };
    }

    case "flood_result":
      return {
        ...state,
        floodResult: action.result,
        ...(action.result.accepted
          ? announce(state, action.result.message, "success")
          : announce(state, action.result.message, "warn")),
      };

    case "medical_demand_accepted":
      return {
        ...state,
        medicalDemandRunId: action.runId,
        ...announce(state, "Medical demand added for C02", "success"),
      };

    case "announcement":
      return {
        ...state,
        ...announce(state, action.message, action.tone ?? "info"),
      };

    case "error_dismissed":
      return { ...state, error: null };

    default:
      return state;
  }
}
