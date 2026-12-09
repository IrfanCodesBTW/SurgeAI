import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import type {
  ConnectionState,
  EdgeRef,
  EventEnvelope,
  Receipt,
  RunMode,
  SimulationSpeed,
} from "../api/types";
import {
  apiClient,
  errorInfo,
  isAbortError,
  newIdempotencyKey,
  type ApiClient,
} from "../api/client";
import { computePermissions, type CommandKey } from "../lib/permissions";
import { modeLabel } from "../lib/format";
import {
  dashboardReducer,
  initialDashboardState,
  type DashboardState,
  type FloodResult,
} from "../state/dashboardReducer";
import { useEventStream } from "./useEventStream";

interface ExecuteCommandOptions {
  command: CommandKey;
  label: string;
  path: string;
  body: Record<string, unknown>;
  successMessage?: string;
  onSuccess?: (receipt: Receipt) => void | Promise<void>;
  onError?: (error: ReturnType<typeof errorInfo>) => void;
}

export interface DashboardController {
  state: DashboardState;
  permissions: ReturnType<typeof computePermissions>;
  lastAnnouncement: DashboardState["announcements"][number] | null;
  actions: {
    startScenario: (scenarioId: string, mode: RunMode) => Promise<void>;
    play: () => Promise<void>;
    pause: () => Promise<void>;
    setSpeed: (speed: SimulationSpeed) => Promise<void>;
    reset: () => Promise<void>;
    floodEdge: (edge: EdgeRef) => Promise<void>;
    addMedicalDemand: () => Promise<void>;
    approveOrder: (orderId: string) => Promise<void>;
    rejectOrder: (orderId: string) => Promise<void>;
    selectEdge: (edge: EdgeRef | null) => void;
    dismissError: () => void;
    retrySnapshot: () => Promise<void>;
  };
}

export function useDashboard(api: ApiClient = apiClient): DashboardController {
  const [state, dispatch] = useReducer(dashboardReducer, initialDashboardState);
  const [streamEpoch, setStreamEpoch] = useState(0);
  const cursorRef = useRef(0);
  const cursorRunRef = useRef<string | null>(null);
  const refreshToken = useRef(0);
  const recoveringRef = useRef(false);
  const startedRef = useRef(false);
  const lastRevisionRef = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const runId = state.snapshot?.run_id ?? null;
  const runIdRef = useRef<string | null>(runId);
  runIdRef.current = runId;

  const loadAux = useCallback(
    async (targetRunId: string) => {
      const [decisionsResult, metricsResult] = await Promise.allSettled([
        api.getDecisions(targetRunId, 0, 200),
        api.getMetrics(targetRunId),
      ]);
      if (decisionsResult.status === "fulfilled") {
        dispatch({
          type: "decisions_loaded",
          runId: targetRunId,
          items: decisionsResult.value.items,
        });
      } else if (!isAbortError(decisionsResult.reason)) {
        dispatch({
          type: "decisions_failed",
          error: errorInfo(decisionsResult.reason),
        });
      }
      if (metricsResult.status === "fulfilled") {
        dispatch({ type: "metrics_loaded", payload: metricsResult.value });
      } else if (!isAbortError(metricsResult.reason)) {
        dispatch({
          type: "metrics_failed",
          error: errorInfo(metricsResult.reason),
        });
      }
    },
    [api],
  );

  const refreshSnapshot = useCallback(
    async (options: { restartStream?: boolean; initial?: boolean } = {}) => {
      const token = refreshToken.current + 1;
      refreshToken.current = token;
      if (!options.initial) {
        dispatch({ type: "snapshot_requested", at: Date.now() });
      }
      try {
        const snapshot = await api.getState();
        if (token !== refreshToken.current) {
          return null;
        }
        cursorRef.current = snapshot.last_seq;
        cursorRunRef.current = snapshot.run_id;
        dispatch({ type: "snapshot_loaded", snapshot, at: Date.now() });
        if (snapshot.run_id) {
          void loadAux(snapshot.run_id);
        }
        if (options.restartStream) {
          setStreamEpoch((epoch) => epoch + 1);
        }
        return snapshot;
      } catch (error) {
        if (isAbortError(error)) {
          return null;
        }
        dispatch({
          type: "snapshot_failed",
          error: errorInfo(error),
          at: Date.now(),
        });
        return null;
      }
    },
    [api, loadAux],
  );

  useEffect(() => {
    if (startedRef.current) {
      return;
    }
    startedRef.current = true;
    void refreshSnapshot({ initial: true });
  }, [refreshSnapshot]);

  // Keep the cursor bound to the active run. A new run must not inherit the
  // previous run's transport sequence.
  useEffect(() => {
    if (!runId || !state.snapshot) {
      return;
    }
    if (cursorRunRef.current !== runId) {
      cursorRunRef.current = runId;
      cursorRef.current = state.snapshot.last_seq;
    } else {
      cursorRef.current = Math.max(
        cursorRef.current,
        state.snapshot.last_seq,
      );
    }
  }, [runId, state.snapshot]);

  // Load history and the scorecard whenever the bound run changes.
  useEffect(() => {
    if (!runId) {
      return;
    }
    lastRevisionRef.current = stateRef.current.domainRevision;
    void loadAux(runId);
  }, [runId, loadAux]);

  // Coalesce authoritative-refresh work for domain events. Clock ticks are
  // excluded from domainRevision so their high rate does not cause fetches.
  useEffect(() => {
    if (!runId || state.domainRevision === lastRevisionRef.current) {
      return;
    }
    lastRevisionRef.current = state.domainRevision;
    const timer = setTimeout(() => {
      void refreshSnapshot({ initial: true });
      void loadAux(runId);
    }, 280);
    return () => {
      clearTimeout(timer);
    };
  }, [state.domainRevision, runId, refreshSnapshot, loadAux]);

  const recover = useCallback(
    async (reason: string) => {
      if (recoveringRef.current) {
        return;
      }
      recoveringRef.current = true;
      try {
        const snapshot = await api.getState();
        cursorRef.current = snapshot.last_seq;
        cursorRunRef.current = snapshot.run_id;
        dispatch({ type: "snapshot_loaded", snapshot, at: Date.now() });
        if (snapshot.run_id) {
          void loadAux(snapshot.run_id);
        }
        setStreamEpoch((epoch) => epoch + 1);
        dispatch({
          type: "announcement",
          message: `Snapshot recovered after ${reason.replaceAll("_", " ")}.`,
          tone: "info",
        });
      } catch (error) {
        if (!isAbortError(error)) {
          dispatch({
            type: "snapshot_failed",
            error: errorInfo(error),
            at: Date.now(),
          });
        }
      } finally {
        recoveringRef.current = false;
      }
    },
    [api, loadAux],
  );

  const onEvent = useCallback((event: EventEnvelope) => {
    dispatch({ type: "stream_event", event, at: Date.now() });
  }, []);

  const onSnapshotRequired = useCallback(
    (reason: string) => {
      dispatch({ type: "snapshot_required", reason, at: Date.now() });
      void recover(reason);
    },
    [recover],
  );

  const onStatus = useCallback((connection: ConnectionState) => {
    dispatch({ type: "stream_status", connection });
  }, []);

  const onParseError = useCallback(() => {
    dispatch({
      type: "announcement",
      message: "Ignored one unreadable event from the stream.",
      tone: "warn",
    });
  }, []);

  useEventStream({
    runId,
    epoch: streamEpoch,
    cursorRef,
    enabled: Boolean(runId),
    api,
    onEvent,
    onSnapshotRequired,
    onStatus,
    onParseError,
  });

  const execute = useCallback(
    async (options: ExecuteCommandOptions): Promise<Receipt | null> => {
      const key = newIdempotencyKey();
      dispatch({
        type: "command_started",
        command: options.command,
        label: options.label,
        key,
        at: Date.now(),
      });
      let receipt: Receipt;
      try {
        receipt = await api.command(options.path, options.body, key);
      } catch (error) {
        const info = errorInfo(error);
        dispatch({
          type: "command_failed",
          error: info,
          command: options.command,
          at: Date.now(),
        });
        options.onError?.(info);
        if (
          info.code === "STALE_RUN" ||
          info.code === "ORDER_NOT_PENDING" ||
          info.code === "ORDER_NOT_FEASIBLE" ||
          info.code === "ROAD_ALREADY_BLOCKED"
        ) {
          void recover("conflict recovery");
        }
        return null;
      }
      dispatch({ type: "command_finished", command: options.command });
      dispatch({
        type: "command_succeeded",
        message: options.successMessage ?? `${options.label} accepted`,
        at: Date.now(),
      });
      try {
        await options.onSuccess?.(receipt);
      } catch (error) {
        dispatch({
          type: "announcement",
          message:
            error instanceof Error
              ? error.message
              : "The command succeeded but the follow-up refresh failed.",
          tone: "warn",
        });
      }
      return receipt;
    },
    [api, recover],
  );

  const startScenario = useCallback(
    async (scenarioId: string, mode: RunMode) => {
      await execute({
        command: "start",
        label: `Start ${scenarioId}`,
        path: `/scenarios/${encodeURIComponent(scenarioId)}/start`,
        body: { mode },
        successMessage: `${scenarioId} starting in ${modeLabel(mode)}`,
        onSuccess: async () => {
          await refreshSnapshot({ restartStream: true });
        },
      });
    },
    [execute, refreshSnapshot],
  );

  const control = useCallback(
    async (
      command: CommandKey,
      operation: "play" | "pause" | "reset",
    ) => {
      const currentRun = runIdRef.current;
      if (!currentRun) {
        return;
      }
      await execute({
        command,
        label: operation,
        path: `/sim/${operation}`,
        body: { run_id: currentRun },
        successMessage:
          operation === "play"
            ? "Playback resumed"
            : operation === "pause"
              ? "Simulation paused"
              : "Run reset accepted",
        onSuccess: async (receipt) => {
          if (operation === "reset" && receipt.run_id !== currentRun) {
            await refreshSnapshot({ restartStream: true });
          }
        },
      });
    },
    [execute, refreshSnapshot],
  );

  const play = useCallback(async () => {
    await control("play", "play");
  }, [control]);

  const pause = useCallback(async () => {
    await control("pause", "pause");
  }, [control]);

  const reset = useCallback(async () => {
    await control("reset", "reset");
  }, [control]);

  const setSpeed = useCallback(
    async (speed: SimulationSpeed) => {
      const currentRun = runIdRef.current;
      if (!currentRun) {
        return;
      }
      await execute({
        command: "speed",
        label: `Set ${speed}× speed`,
        path: "/sim/speed",
        body: { run_id: currentRun, speed },
        successMessage: `Speed set to ${speed}×`,
      });
    },
    [execute],
  );

  const floodEdge = useCallback(
    async (edge: EdgeRef) => {
      const currentRun = runIdRef.current;
      if (!currentRun) {
        return;
      }
      const label = `Flood [${edge[0]},${edge[1]},${edge[2]}]`;
      await execute({
        command: "flood",
        label,
        path: "/events/flood-road",
        body: { run_id: currentRun, edge },
        successMessage: `${label} accepted`,
        onSuccess: (receipt) => {
          const result: FloodResult = {
            edge,
            accepted: true,
            message: "Flood committed",
            acceptedSeq: receipt.accepted_seq,
            at: Date.now(),
          };
          dispatch({ type: "flood_result", result });
        },
        onError: (info) => {
          const result: FloodResult = {
            edge,
            accepted: false,
            message: info.message,
            at: Date.now(),
          };
          dispatch({ type: "flood_result", result });
        },
      });
    },
    [execute],
  );

  const addMedicalDemand = useCallback(async () => {
    const currentRun = runIdRef.current;
    if (!currentRun) {
      return;
    }
    await execute({
      command: "demand",
      label: "Add medical demand",
      path: "/events/new-demand",
      body: {
        run_id: currentRun,
        camp_id: "C02",
        sku: "medical_kits",
        quantity: 60,
      },
      successMessage: "Medical demand accepted for C02",
      onSuccess: () => {
        dispatch({ type: "medical_demand_accepted", runId: currentRun });
      },
    });
  }, [execute]);

  const decideOrder = useCallback(
    async (orderId: string, decision: "approve" | "reject") => {
      const currentRun = runIdRef.current;
      if (!currentRun) {
        return;
      }
      await execute({
        command: "approval",
        label: `${decision === "approve" ? "Approve" : "Reject"} order`,
        path: `/orders/${encodeURIComponent(orderId)}/${decision}`,
        body: { run_id: currentRun },
        successMessage: `Order ${decision === "approve" ? "approved" : "rejected"}`,
      });
    },
    [execute],
  );

  const approveOrder = useCallback(
    async (orderId: string) => {
      await decideOrder(orderId, "approve");
    },
    [decideOrder],
  );

  const rejectOrder = useCallback(
    async (orderId: string) => {
      await decideOrder(orderId, "reject");
    },
    [decideOrder],
  );

  const selectEdge = useCallback((edge: EdgeRef | null) => {
    dispatch({ type: "select_edge", edge });
  }, []);

  const dismissError = useCallback(() => {
    dispatch({ type: "error_dismissed" });
  }, []);

  const retrySnapshot = useCallback(async () => {
    await refreshSnapshot({ restartStream: true });
  }, [refreshSnapshot]);

  const permissions = useMemo(() => {
    const pending: Partial<Record<CommandKey, boolean>> = {};
    for (const key of Object.keys(state.pending) as CommandKey[]) {
      pending[key] = true;
    }
    const apiReady =
      state.snapshotLoaded && state.loadError === null && !state.loading;
    return computePermissions({
      mode: state.snapshot?.mode ?? null,
      scenarioId: state.snapshot?.scenario_id ?? null,
      runActive: Boolean(runId),
      status: state.snapshot?.status ?? null,
      apiReady,
      recovering:
        state.recovering || state.connection === "reconnecting",
      pending,
    });
  }, [
    state.pending,
    state.snapshotLoaded,
    state.loadError,
    state.loading,
    state.snapshot?.mode,
    state.snapshot?.scenario_id,
    state.snapshot?.status,
    state.recovering,
    state.connection,
    runId,
  ]);

  const lastAnnouncement =
    state.announcements[state.announcements.length - 1] ?? null;

  return {
    state,
    permissions,
    lastAnnouncement,
    actions: {
      startScenario,
      play,
      pause,
      setSpeed,
      reset,
      floodEdge,
      addMedicalDemand,
      approveOrder,
      rejectOrder,
      selectEdge,
      dismissError,
      retrySnapshot,
    },
  };
}
