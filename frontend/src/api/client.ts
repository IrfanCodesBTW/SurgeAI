import type {
  ApiErrorInfo,
  DecisionsResponse,
  MetricsPayload,
  Receipt,
  RoadCollection,
  Snapshot,
} from "./types";
import {
  isRecord,
  normalizeDecisionsResponse,
  normalizeMetrics,
  normalizeRoadCollection,
  normalizeSnapshot,
} from "./normalize";

const DEFAULT_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly details?: unknown;
  readonly hint?: string;

  constructor(info: ApiErrorInfo) {
    super(info.message);
    this.name = "ApiError";
    this.code = info.code;
    this.status = info.status;
    this.details = info.details;
    this.hint = info.hint;
  }
}

const ERROR_COPY: Record<
  string,
  { message: string; hint: string; status?: number }
> = {
  STALE_RUN: {
    message: "This run is no longer active.",
    hint: "Reloading the authoritative snapshot before any new command.",
  },
  REPLAY_READ_ONLY: {
    message: "Recorded replay is read-only.",
    hint: "Playback controls are available, but incident and approval actions are disabled.",
  },
  MODE_UNAVAILABLE: {
    message: "The selected runtime mode is unavailable.",
    hint: "Choose another mode. A live mode needs its provider credential; replay needs its recording.",
  },
  ROAD_ALREADY_BLOCKED: {
    message: "That road is already blocked.",
    hint: "The map has been refreshed. Choose a different directed edge key.",
  },
  IDEMPOTENCY_CONFLICT: {
    message: "A different request already used this idempotency key.",
    hint: "Start the action again so the dashboard can generate a fresh key.",
  },
  ORDER_NOT_PENDING: {
    message: "This order is no longer awaiting approval.",
    hint: "The order state changed elsewhere. The latest snapshot is being loaded.",
  },
  ORDER_NOT_FEASIBLE: {
    message: "Approval can no longer satisfy the hard constraints.",
    hint: "Review the current route, stock and reservation state before deciding.",
  },
  INVALID_COMMAND: {
    message: "The command was rejected as invalid.",
    hint: "Check the selected road or entity and retry.",
  },
  BAD_REQUEST: {
    message: "The dashboard sent an incomplete command.",
    hint: "Reload the snapshot and retry the action.",
  },
  NOT_FOUND: {
    message: "The requested scenario, order or entity was not found.",
    hint: "Refresh the snapshot; the run may have restarted.",
  },
  VALIDATION_ERROR: {
    message: "The command body failed API validation.",
    hint: "Check the selected road, speed or entity ID, then reload the snapshot.",
  },
  NETWORK_ERROR: {
    message: "The dashboard API is not reachable.",
    hint: "Start the local FastAPI backend, then retry.",
  },
  SERVER_ERROR: {
    message: "The dashboard API returned a server error.",
    hint: "Check the backend log, then retry. In development this usually means the API or its proxy is not running.",
  },
  TIMEOUT: {
    message: "The dashboard API did not respond in time.",
    hint: "The command may still commit. Reusing the same idempotency key is safe.",
  },
  INVALID_RESPONSE: {
    message: "The dashboard API returned an unexpected response.",
    hint: "Check the backend version against the API contract.",
  },
  UNKNOWN: {
    message: "The command failed.",
    hint: "Retry, or reload the current snapshot.",
  },
};

export function errorInfo(
  error: unknown,
  fallback: Partial<ApiErrorInfo> = {},
): ApiErrorInfo {
  if (error instanceof ApiError) {
    return {
      code: error.code,
      message: error.message,
      status: error.status,
      details: error.details,
      hint: error.hint,
    };
  }
  const copy = ERROR_COPY[fallback.code ?? "UNKNOWN"] ?? ERROR_COPY.UNKNOWN;
  return {
    code: fallback.code ?? "UNKNOWN",
    message:
      fallback.message ??
      (error instanceof Error && error.message
        ? error.message
        : copy.message),
    status: fallback.status,
    details: fallback.details,
    hint: fallback.hint ?? copy.hint,
  };
}

function mappedError(
  code: string,
  status: number,
  message?: string,
  details?: unknown,
): ApiError {
  const copy = ERROR_COPY[code];
  return new ApiError({
    code,
    status,
    message: message && message.trim() !== "" ? message : (copy?.message ?? code),
    hint: copy?.hint,
    details,
  });
}

function statusCodeToError(status: number, payload: unknown): ApiError {
  const envelope = isRecord(payload) ? payload.error : undefined;
  const code =
    isRecord(envelope) && typeof envelope.code === "string"
      ? envelope.code
      : status === 400
        ? "BAD_REQUEST"
        : status === 404
          ? "NOT_FOUND"
          : status === 422
            ? "VALIDATION_ERROR"
            : status >= 500
              ? "SERVER_ERROR"
              : "UNKNOWN";
  const message =
    isRecord(envelope) && typeof envelope.message === "string"
      ? envelope.message
      : undefined;
  return mappedError(
    code,
    status,
    message,
    isRecord(envelope) ? envelope.details : undefined,
  );
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

function randomKey(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  return `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function newIdempotencyKey(): string {
  return randomKey();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.trim() === "") {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export interface ApiClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
}

export class ApiClient {
  readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: ApiClientOptions = {}) {
    const configured = options.baseUrl ?? import.meta.env.VITE_API_BASE_URL ?? "";
    this.baseUrl = configured.replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  url(path: string): string {
    return `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  }

  streamUrl(runId: string, afterSeq: number): string {
    const query = new URLSearchParams({
      run_id: runId,
      after_seq: String(Math.max(0, afterSeq)),
    });
    return this.url(`/stream?${query.toString()}`);
  }

  private async request(
    path: string,
    init: RequestInit,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const controller = new AbortController();
    const abortFromParent = () => controller.abort();
    signal?.addEventListener("abort", abortFromParent, { once: true });
    const timeout = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const response = await fetch(this.url(path), {
        ...init,
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          ...init.headers,
        },
      });
      const payload = await readJson(response);
      if (!response.ok) {
        throw statusCodeToError(response.status, payload);
      }
      return payload;
    } catch (error) {
      if (isAbortError(error)) {
        if (signal?.aborted) {
          throw error;
        }
        throw mappedError("TIMEOUT", 0);
      }
      if (error instanceof ApiError) {
        throw error;
      }
      throw mappedError(
        "NETWORK_ERROR",
        0,
        error instanceof Error ? error.message : undefined,
      );
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abortFromParent);
    }
  }

  async getState(signal?: AbortSignal): Promise<Snapshot> {
    const payload = await this.request("/state", { method: "GET" }, signal);
    if (!isRecord(payload) || !("run_id" in payload)) {
      throw mappedError("INVALID_RESPONSE", 0);
    }
    return normalizeSnapshot(payload);
  }

  async getDecisions(
    runId: string,
    afterSeq = 0,
    limit = 200,
    signal?: AbortSignal,
  ): Promise<DecisionsResponse> {
    const query = new URLSearchParams({
      run_id: runId,
      after_seq: String(Math.max(0, afterSeq)),
      limit: String(Math.min(200, Math.max(1, limit))),
    });
    const payload = await this.request(
      `/decisions?${query.toString()}`,
      { method: "GET" },
      signal,
    );
    if (!isRecord(payload)) {
      throw mappedError("INVALID_RESPONSE", 0);
    }
    return normalizeDecisionsResponse(payload);
  }

  async getMetrics(runId: string, signal?: AbortSignal): Promise<MetricsPayload> {
    const query = new URLSearchParams({ run_id: runId });
    const payload = await this.request(
      `/metrics?${query.toString()}`,
      { method: "GET" },
      signal,
    );
    if (!isRecord(payload)) {
      throw mappedError("INVALID_RESPONSE", 0);
    }
    return normalizeMetrics(payload);
  }

  async getRoads(signal?: AbortSignal): Promise<RoadCollection> {
    const payload = await this.request("/map/roads", { method: "GET" }, signal);
    if (!isRecord(payload) || payload.type !== "FeatureCollection") {
      throw mappedError(
        "INVALID_RESPONSE",
        0,
        "Map data is not a GeoJSON FeatureCollection.",
      );
    }
    return normalizeRoadCollection(payload);
  }

  /**
   * POST with a mandatory Idempotency-Key. A transport failure is retried once
   * with the same key so a lost response cannot apply the action twice.
   */
  async command(
    path: string,
    body: Record<string, unknown>,
    idempotencyKey: string = newIdempotencyKey(),
    signal?: AbortSignal,
  ): Promise<Receipt> {
    if (!idempotencyKey) {
      throw mappedError("BAD_REQUEST", 400, "Missing idempotency key.");
    }

    const send = async (): Promise<unknown> =>
      this.request(
        path,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify(body),
        },
        signal,
      );

    let payload: unknown;
    try {
      payload = await send();
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === "NETWORK_ERROR" || error.code === "TIMEOUT") &&
        !signal?.aborted
      ) {
        await sleep(250);
        payload = await send();
      } else {
        throw error;
      }
    }

    if (!isRecord(payload)) {
      throw mappedError("INVALID_RESPONSE", 0);
    }
    const runId = payload.run_id;
    const acceptedSeq = payload.accepted_seq;
    const eventId = payload.event_id;
    if (
      typeof runId !== "string" ||
      typeof acceptedSeq !== "number" ||
      typeof eventId !== "string"
    ) {
      throw mappedError(
        "INVALID_RESPONSE",
        0,
        "Command receipt is missing run_id, accepted_seq or event_id.",
      );
    }
    return {
      run_id: runId,
      accepted_seq: acceptedSeq,
      event_id: eventId,
    };
  }
}

export const apiClient = new ApiClient();
