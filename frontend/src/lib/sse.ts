import type { EventEnvelope } from "../api/types";
import { parseEventEnvelope } from "../api/normalize";

export interface SseMessage {
  id?: string;
  event?: string;
  data: string;
  retry?: number;
}

export interface SseParser {
  push: (chunk: string) => void;
  flush: () => void;
}

/**
 * Incremental server-sent events parser. It tolerates chunk boundaries inside
 * a line or a CRLF pair, ignores heartbeat comments, and dispatches only
 * messages with a data field.
 */
export function createSseParser(
  onMessage: (message: SseMessage) => void,
): SseParser {
  let buffer = "";
  let id: string | undefined;
  let event: string | undefined;
  let dataLines: string[] = [];
  let retry: number | undefined;

  const dispatch = () => {
    if (dataLines.length > 0) {
      onMessage({
        id,
        event,
        data: dataLines.join("\n"),
        retry,
      });
    }
    id = undefined;
    event = undefined;
    dataLines = [];
    retry = undefined;
  };

  const processLine = (line: string) => {
    if (line === "") {
      dispatch();
      return;
    }
    if (line.startsWith(":")) {
      return;
    }
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) {
      value = value.slice(1);
    }
    switch (field) {
      case "id":
        id = value;
        break;
      case "event":
        event = value;
        break;
      case "data":
        dataLines.push(value);
        break;
      case "retry": {
        const parsed = Number(value);
        if (Number.isInteger(parsed) && parsed >= 0) {
          retry = parsed;
        }
        break;
      }
      default:
        break;
    }
  };

  return {
    push(chunk: string) {
      buffer += chunk;
      const endsWithCarriageReturn = buffer.endsWith("\r");
      const pending = endsWithCarriageReturn ? buffer.slice(0, -1) : buffer;
      const normalised = pending.replaceAll("\r\n", "\n").replaceAll("\r", "\n");
      const lines = normalised.split("\n");
      buffer = endsWithCarriageReturn
        ? `${lines.pop() ?? ""}\r`
        : (lines.pop() ?? "");
      for (const line of lines) {
        processLine(line);
      }
    },
    flush() {
      if (buffer !== "") {
        processLine(buffer.replace(/\r$/, ""));
        buffer = "";
      }
      dispatch();
    },
  };
}

export interface SnapshotRequired {
  reason: "gap" | "run_changed" | "unknown";
}

export function snapshotRequiredFrom(
  message: SseMessage,
): SnapshotRequired | null {
  if (message.event === "snapshot_required") {
    return { reason: readReason(message.data) };
  }
  if (!message.data) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(message.data);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      (parsed as { type?: unknown }).type === "snapshot_required"
    ) {
      return {
        reason: readReason(parsed),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function readReason(value: unknown): "gap" | "run_changed" | "unknown" {
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return value === "gap" || value === "run_changed" ? value : "unknown";
    }
  }
  if (typeof parsed === "object" && parsed !== null) {
    const reason = (parsed as { reason?: unknown }).reason;
    if (reason === "gap" || reason === "run_changed") {
      return reason;
    }
  }
  return "unknown";
}

export function parseDomainEvent(message: SseMessage): EventEnvelope | null {
  if (message.event && message.event !== "message") {
    return null;
  }
  if (!message.data) {
    return null;
  }
  try {
    return parseEventEnvelope(JSON.parse(message.data));
  } catch {
    return null;
  }
}

export async function readEventStream(
  response: Response,
  onMessage: (message: SseMessage) => void,
): Promise<void> {
  if (!response.body) {
    throw new Error("Event stream response has no body");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser(onMessage);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        parser.flush();
        return;
      }
      parser.push(decoder.decode(value, { stream: true }));
    }
  } finally {
    reader.releaseLock();
  }
}
