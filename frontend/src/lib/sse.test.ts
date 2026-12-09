import { describe, expect, it } from "vitest";
import {
  createSseParser,
  parseDomainEvent,
  snapshotRequiredFrom,
  type SseMessage,
} from "./sse";

function collect(): { messages: SseMessage[]; push: (chunk: string) => void; flush: () => void } {
  const messages: SseMessage[] = [];
  const parser = createSseParser((message) => {
    messages.push(message);
  });
  return { messages, push: parser.push, flush: parser.flush };
}

describe("SSE parser", () => {
  it("parses a domain event split across arbitrary chunks", () => {
    const stream = collect();
    stream.push('id: 42\ndata: {"event_id":"e42","seq":42,');
    stream.push('"run_id":"run-a","sim_time_ms":10000,"type":"RoadBlocked",');
    stream.push('"schema_version":1,"payload":{"edge":[2,3,0]}}\n\n');
    expect(stream.messages).toHaveLength(1);
    const message = stream.messages[0];
    expect(message.id).toBe("42");
    const event = parseDomainEvent(message);
    expect(event?.seq).toBe(42);
    expect(event?.type).toBe("RoadBlocked");
  });

  it("ignores comment heartbeats", () => {
    const stream = collect();
    stream.push(": heartbeat\n\n");
    stream.push(": heartbeat\n\n");
    expect(stream.messages).toHaveLength(0);
  });

  it("handles CRLF split across chunk boundaries", () => {
    const stream = collect();
    stream.push("id: 7\r");
    stream.push("\ndata: {\"seq\":7}\r\n\r\n");
    expect(stream.messages).toHaveLength(1);
    expect(stream.messages[0].id).toBe("7");
    expect(stream.messages[0].data).toBe('{"seq":7}');
  });

  it("joins multi-line data fields", () => {
    const stream = collect();
    stream.push("data: first\ndata: second\n\n");
    expect(stream.messages[0].data).toBe("first\nsecond");
  });

  it("flushes a complete trailing message", () => {
    const stream = collect();
    stream.push("data: tail");
    stream.flush();
    expect(stream.messages[0].data).toBe("tail");
  });
});

describe("SSE control and domain message classification", () => {
  it("detects snapshot_required event names and payload types", () => {
    expect(
      snapshotRequiredFrom({
        event: "snapshot_required",
        data: '{"reason":"gap"}',
      }),
    ).toEqual({ reason: "gap" });
    expect(
      snapshotRequiredFrom({
        data: '{"type":"snapshot_required","reason":"run_changed"}',
      }),
    ).toEqual({ reason: "run_changed" });
    expect(
      snapshotRequiredFrom({ data: '{"seq":10,"type":"RoadBlocked"}' }),
    ).toBeNull();
  });

  it("rejects malformed domain events", () => {
    expect(parseDomainEvent({ data: "not-json" })).toBeNull();
    expect(
      parseDomainEvent({ data: '{"type":"RoadBlocked","seq":2}' }),
    ).toBeNull();
  });

  it("does not treat a named control event as a domain event", () => {
    expect(
      parseDomainEvent({
        event: "snapshot_required",
        data: '{"event_id":"e","seq":4,"run_id":"r","sim_time_ms":1,"type":"x","schema_version":1}',
      }),
    ).toBeNull();
  });
});
