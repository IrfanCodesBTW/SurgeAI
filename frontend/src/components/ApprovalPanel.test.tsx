import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApprovalPanel } from "./ApprovalPanel";
import { computePermissions } from "../lib/permissions";
import {
  initialDashboardState,
  type DashboardState,
} from "../state/dashboardReducer";
import { makeSnapshot } from "../test/fixtures";
import type { Order } from "../api/types";

const order: Order = {
  order_id: "5a699bf2-fca5-4554-b495-92436e24593d",
  camp_id: "C02",
  supplier_id: "S02",
  items: { medical_kits: 60 },
  total_paise: 6_000_000,
  status: "pending_approval",
  revision: 1,
};

function stateWith(
  orders: Order[],
  overrides: Partial<DashboardState> = {},
): DashboardState {
  return {
    ...initialDashboardState,
    snapshotLoaded: true,
    loading: false,
    snapshot: makeSnapshot({
      run_id: "run-a",
      scenario_id: "S2",
      orders,
      camps: [
        {
          camp_id: "C02",
          name: "River camp",
          node_id: 4,
          priority: 3,
          demand: { medical_kits: 60 },
        },
      ],
      suppliers: [
        {
          supplier_id: "S02",
          name: "North depot",
          node_id: 2,
          stock: { medical_kits: 60 },
          unit_price_paise: { medical_kits: 100_000 },
        },
      ],
    }),
    ...overrides,
  };
}

function permissionsFor(_state: DashboardState, mode: "live_deepseek" | "replay") {
  return computePermissions({
    mode,
    scenarioId: "S2",
    runActive: true,
    status: "paused",
    apiReady: true,
    recovering: false,
    pending: {},
  });
}

describe("approval panel", () => {
  it("shows only pending orders with item, cost and camp context", () => {
    const state = stateWith([order]);
    render(
      <ApprovalPanel
        state={state}
        permissions={permissionsFor(state, "live_deepseek")}
        mode="live_deepseek"
        onApprove={() => {}}
        onReject={() => {}}
        onAddMedicalDemand={() => {}}
      />,
    );

    expect(screen.getByText(/Order 5a699bf2/)).toBeTruthy();
    expect(screen.getAllByText("₹60,000").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/60 medical kits/).length).toBeGreaterThan(0);
    expect(screen.getByText(/C02 · River camp/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
  });

  it("hides approval actions for non-pending orders", () => {
    const state = stateWith([{ ...order, status: "placed" }]);
    render(
      <ApprovalPanel
        state={state}
        permissions={permissionsFor(state, "live_deepseek")}
        mode="live_deepseek"
        onApprove={() => {}}
        onReject={() => {}}
        onAddMedicalDemand={() => {}}
      />,
    );

    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByText("No approvals pending")).toBeTruthy();
    expect(screen.getByText("All orders (1)")).toBeTruthy();
  });

  it("requires confirmation before rejecting", () => {
    const state = stateWith([order]);
    const onReject = vi.fn();
    render(
      <ApprovalPanel
        state={state}
        permissions={permissionsFor(state, "live_deepseek")}
        mode="live_deepseek"
        onApprove={() => {}}
        onReject={onReject}
        onAddMedicalDemand={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(onReject).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm reject" }));
    expect(onReject).toHaveBeenCalledWith(order.order_id);
  });

  it("approves with one click and passes the order ID", () => {
    const state = stateWith([order]);
    const onApprove = vi.fn();
    render(
      <ApprovalPanel
        state={state}
        permissions={permissionsFor(state, "live_deepseek")}
        mode="live_deepseek"
        onApprove={onApprove}
        onReject={() => {}}
        onAddMedicalDemand={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onApprove).toHaveBeenCalledWith(order.order_id);
  });

  it("keeps pending orders visible but read-only in replay", () => {
    const state = stateWith([order], {
      snapshot: makeSnapshot({
        run_id: "run-a",
        scenario_id: "S2",
        mode: "replay",
        orders: [order],
      }),
    });
    render(
      <ApprovalPanel
        state={state}
        permissions={permissionsFor(state, "replay")}
        mode="replay"
        onApprove={() => {}}
        onReject={() => {}}
        onAddMedicalDemand={() => {}}
      />,
    );

    expect(screen.getByText(/Recorded replay is read-only/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
    expect(screen.queryByText("Add medical demand")).toBeNull();
  });

  it("disables the S2 medical extension after acceptance in the run", () => {
    const state = stateWith([], { medicalDemandRunId: "run-a" });
    render(
      <ApprovalPanel
        state={state}
        permissions={permissionsFor(state, "live_deepseek")}
        mode="live_deepseek"
        onApprove={() => {}}
        onReject={() => {}}
        onAddMedicalDemand={() => {}}
      />,
    );

    const button = screen.getByRole("button", { name: "Demand added" });
    expect(button).toHaveProperty("disabled", true);
  });
});
