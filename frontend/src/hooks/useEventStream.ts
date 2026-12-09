import { useEffect, useRef } from "react";
import type { ConnectionState, EventEnvelope } from "../api/types";
import { apiClient, isAbortError, type ApiClient } from "../api/client";
import {
  parseDomainEvent,
  readEventStream,
  snapshotRequiredFrom,
  type SseMessage,
} from "../lib/sse";

interface StreamHandlers {
  onEvent: (event: EventEnvelope) => void;
  onSnapshotRequired: (reason: string) => void;
  onStatus: (status: ConnectionState) => void;
  onParseError?: (message: SseMessage) => void;
}

interface EventStreamOptions extends StreamHandlers {
  runId: string | null;
  epoch: number;
  cursorRef: { current: number };
  enabled: boolean;
  api?: ApiClient;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Reads the active run's SSE stream with an explicit cursor. The browser cannot
 * set Last-Event-ID by hand on EventSource, so this uses fetch streaming and
 * sends both `after_seq` and `Last-Event-ID`. Reconnects use the latest
 * processed sequence, and a snapshot_required control event stops the stream
 * so the caller can rehydrate and restart with a fresh epoch.
 */
export function useEventStream(options: EventStreamOptions): void {
  const handlersRef = useRef<StreamHandlers>({
    onEvent: options.onEvent,
    onSnapshotRequired: options.onSnapshotRequired,
    onStatus: options.onStatus,
    onParseError: options.onParseError,
  });
  handlersRef.current = {
    onEvent: options.onEvent,
    onSnapshotRequired: options.onSnapshotRequired,
    onStatus: options.onStatus,
    onParseError: options.onParseError,
  };

  const { runId, epoch, enabled, cursorRef } = options;
  const api = options.api ?? apiClient;

  useEffect(() => {
    if (!enabled || !runId) {
      return;
    }

    let cancelled = false;
    let stopped = false;
    const controller = new AbortController();
    let retryDelay = 1000;
    let attempts = 0;

    const connect = async () => {
      while (!cancelled && !stopped) {
        handlersRef.current.onStatus(attempts === 0 ? "connecting" : "reconnecting");
        try {
          const afterSeq = Math.max(0, cursorRef.current);
          const headers: Record<string, string> = {
            Accept: "text/event-stream",
            "Cache-Control": "no-store",
          };
          if (afterSeq > 0) {
            headers["Last-Event-ID"] = String(afterSeq);
          }
          const response = await fetch(api.streamUrl(runId, afterSeq), {
            method: "GET",
            headers,
            signal: controller.signal,
            cache: "no-store",
          });
          if (!response.ok) {
            throw new Error(`Event stream returned HTTP ${response.status}`);
          }
          attempts = 0;
          retryDelay = 1000;
          handlersRef.current.onStatus("live");

          await readEventStream(response, (message) => {
            if (stopped || cancelled) {
              return;
            }
            if (typeof message.retry === "number" && message.retry > 0) {
              retryDelay = message.retry;
            }
            const snapshotRequired = snapshotRequiredFrom(message);
            if (snapshotRequired) {
              stopped = true;
              handlersRef.current.onSnapshotRequired(snapshotRequired.reason);
              controller.abort();
              return;
            }
            const event = parseDomainEvent(message);
            if (!event) {
              if (message.data && message.data.trim() !== "") {
                handlersRef.current.onParseError?.(message);
              }
              return;
            }
            cursorRef.current = Math.max(cursorRef.current, event.seq);
            handlersRef.current.onEvent(event);
          });

          if (cancelled || stopped) {
            return;
          }
        } catch (error) {
          if (cancelled || stopped || isAbortError(error) || controller.signal.aborted) {
            return;
          }
          handlersRef.current.onStatus("reconnecting");
        }

        attempts += 1;
        await wait(Math.min(10_000, retryDelay * 2 ** Math.min(attempts - 1, 4)));
      }
    };

    void connect();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [runId, epoch, enabled, cursorRef, api]);
}
