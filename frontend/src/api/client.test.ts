import { describe, expect, it, vi } from "vitest";
import { ApiClient, ApiError } from "./client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("API client command contract", () => {
  it("sends a root-path POST with JSON and an Idempotency-Key", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        run_id: "run-a",
        accepted_seq: 41,
        event_id: "event-41",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const client = new ApiClient({ baseUrl: "http://127.0.0.1:8000" });
    const receipt = await client.command(
      "/events/flood-road",
      { run_id: "run-a", edge: [2, 3, 0] },
      "key-123",
    );

    expect(receipt.accepted_seq).toBe(41);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:8000/events/flood-road");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      "key-123",
    );
    expect(JSON.parse(String(init.body))).toEqual({
      run_id: "run-a",
      edge: [2, 3, 0],
    });
  });

  it("maps a stale-run conflict to a typed error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          {
            error: {
              code: "STALE_RUN",
              message: "Reload the active run before retrying.",
              details: {},
            },
          },
          409,
        ),
      ),
    );
    const client = new ApiClient({ baseUrl: "" });
    await expect(
      client.command("/sim/play", { run_id: "run-a" }, "key-1"),
    ).rejects.toMatchObject({
      code: "STALE_RUN",
      status: 409,
    });
    await expect(
      new ApiClient({ baseUrl: "" }).command(
        "/sim/play",
        { run_id: "run-a" },
        "key-2",
      ),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it("retries a lost response once with the same idempotency key", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("network down"))
      .mockResolvedValueOnce(
        jsonResponse({
          run_id: "run-a",
          accepted_seq: 5,
          event_id: "event-5",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const client = new ApiClient({ baseUrl: "" });
    const receipt = await client.command(
      "/sim/pause",
      { run_id: "run-a" },
      "same-key",
    );
    expect(receipt.run_id).toBe("run-a");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const headers = fetchMock.mock.calls.map(
      (call) =>
        (call[1] as RequestInit).headers as Record<string, string>,
    );
    expect(headers[0]["Idempotency-Key"]).toBe("same-key");
    expect(headers[1]["Idempotency-Key"]).toBe("same-key");
  });

  it("builds the stream URL with run_id and after_seq", () => {
    const client = new ApiClient({ baseUrl: "http://127.0.0.1:8000" });
    expect(client.streamUrl("run a", 42)).toBe(
      "http://127.0.0.1:8000/stream?run_id=run+a&after_seq=42",
    );
  });

  it("normalises an empty state snapshot without inventing a run", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          schema_version: 1,
          run_id: null,
          last_seq: 0,
          scenario_id: null,
          mode: null,
          sim_time_ms: 0,
          status: null,
          speed: 1,
        }),
      ),
    );
    const snapshot = await new ApiClient({ baseUrl: "" }).getState();
    expect(snapshot.run_id).toBeNull();
    expect(snapshot.vehicles).toEqual([]);
    expect(snapshot.available_modes).toEqual([]);
  });
});
