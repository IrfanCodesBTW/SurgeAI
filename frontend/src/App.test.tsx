import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

vi.mock("./components/MapView", () => ({
  MapView: () => <div data-testid="map-stub" />,
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const emptyState = {
  schema_version: 1,
  run_id: null,
  last_seq: 0,
  scenario_id: null,
  mode: null,
  seed: null,
  graph_id: null,
  sim_time_ms: 0,
  status: null,
  speed: 1,
  vehicles: [],
  suppliers: [],
  camps: [],
  hazards: [],
  routes: [],
  orders: [],
  available_modes: [],
  approval_threshold_paise: 5_000_000,
};

describe("dashboard shell without a backend run", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the empty state and keeps Start available once state loads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/map/roads")) {
          return jsonResponse({ type: "FeatureCollection", features: [] });
        }
        if (url.includes("/state")) {
          return jsonResponse(emptyState);
        }
        return jsonResponse({ error: { code: "NOT_FOUND", message: "no" } }, 404);
      }),
    );

    render(<App />);

    expect(screen.getByRole("heading", { name: "Surge AI" })).toBeTruthy();
    expect(await screen.findByText("No active run")).toBeTruthy();
    expect(screen.getByText("Start a scenario to see decisions")).toBeTruthy();
    expect(screen.getByText("No approvals pending")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Scorecard" })).toBeTruthy();
    expect(await screen.findByRole("combobox", { name: /Road/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start" })).toHaveProperty(
      "disabled",
      false,
    );
    expect(
      screen.getByText(/Suppliers, vehicles, camps and demonstrated hazards/),
    ).toBeTruthy();
  });

  it("preselects the Gemini judging profile when it is configured", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/map/roads")) {
          return jsonResponse({ type: "FeatureCollection", features: [] });
        }
        if (url.includes("/state")) {
          return jsonResponse({
            ...emptyState,
            available_modes: [
              { mode: "live_gemini", available: true, reason: null },
              { mode: "offline_sim", available: true, reason: null },
              { mode: "replay", available: true, reason: null },
            ],
          });
        }
        return jsonResponse({ error: { code: "NOT_FOUND", message: "no" } }, 404);
      }),
    );

    render(<App />);

    const select = (await screen.findByRole("combobox", {
      name: "Mode",
    })) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe("live_gemini"));
  });

  it("shows a retryable API error instead of pretending to be live", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );

    render(<App />);

    expect(await screen.findByText("Dashboard API unavailable")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start" })).toHaveProperty(
      "disabled",
      true,
    );
  });
});
