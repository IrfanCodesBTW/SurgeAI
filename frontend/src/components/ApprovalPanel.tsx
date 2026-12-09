import { useState } from "react";
import type { Order, RunMode } from "../api/types";
import type { DashboardState } from "../state/dashboardReducer";
import type { Permissions } from "../lib/permissions";
import {
  formatInr,
  formatItems,
  isInteractiveMode,
} from "../lib/format";

interface ApprovalPanelProps {
  state: DashboardState;
  permissions: Permissions;
  mode: RunMode | null;
  onApprove: (orderId: string) => void;
  onReject: (orderId: string) => void;
  onAddMedicalDemand: () => void;
}

function shortId(value: string): string {
  return value.length > 12 ? `${value.slice(0, 8)}…` : value;
}

function orderStatusLabel(order: Order): string {
  return (order.status ?? "unknown").replaceAll("_", " ");
}

export function ApprovalPanel({
  state,
  permissions,
  mode,
  onApprove,
  onReject,
  onAddMedicalDemand,
}: ApprovalPanelProps) {
  const [confirmReject, setConfirmReject] = useState<string | null>(null);
  const snapshot = state.snapshot;
  const runId = snapshot?.run_id ?? null;
  const pending = (snapshot?.orders ?? []).filter(
    (order) => order.status === "pending_approval",
  );
  const allOrders = snapshot?.orders ?? [];
  const replay = mode === "replay";
  const interactive = isInteractiveMode(mode);
  const threshold = snapshot?.approval_threshold_paise ?? null;
  const medicalAccepted = runId !== null && state.medicalDemandRunId === runId;
  const supplierS02 = (snapshot?.suppliers ?? []).find(
    (supplier) => supplier.supplier_id === "S02",
  );
  const medicalUnitPaise = supplierS02?.unit_price_paise?.medical_kits ?? null;
  const expectedMedicalPaise =
    medicalUnitPaise === null ? null : medicalUnitPaise * 60;
  const campName = (campId: string) =>
    (snapshot?.camps ?? []).find((camp) => camp.camp_id === campId)?.name ??
    campId;
  const supplierName = (supplierId: string) =>
    (snapshot?.suppliers ?? []).find(
      (supplier) => supplier.supplier_id === supplierId,
    )?.name ?? supplierId;
  const approvalPending = Boolean(state.pending.approval);

  return (
    <section
      id="approval-panel"
      className="floating-card approval-panel"
      aria-labelledby="approval-heading"
      data-stale={
        state.recovering || state.connection === "reconnecting" || undefined
      }
    >
      <div className="card-head">
        <div>
          <h2 id="approval-heading" className="section-label">
            Approvals
          </h2>
          <p className="card-sub">
            {threshold !== null
              ? `Manual gate above ${formatInr(threshold)}`
              : "Manual gate on high-value orders"}
          </p>
        </div>
        <span className="count-bubble">{pending.length}</span>
      </div>

      {!runId ? (
        <div className="empty-state compact">
          <strong>No approvals pending</strong>
          <p>Start a scenario to review high-value orders before dispatch.</p>
        </div>
      ) : pending.length === 0 ? (
        <div className="empty-state compact">
          <strong>No approvals pending</strong>
          <p>
            {replay
              ? "This recorded run has no pending approvals."
              : "High-value orders wait here before dispatch."}
          </p>
        </div>
      ) : (
        <ul className="approval-list">
          {pending.map((order) => {
            const aboveThreshold =
              threshold !== null &&
              order.total_paise !== null &&
              order.total_paise !== undefined &&
              order.total_paise > threshold;
            const rejecting = confirmReject === order.order_id;
            return (
              <li key={order.order_id} className="approval-card">
                <div
                  className="approval-top"
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && rejecting) {
                      setConfirmReject(null);
                    }
                  }}
                >
                  <div>
                    <span className="order-id" title={order.order_id}>
                      Order {shortId(order.order_id)}
                    </span>
                    <span className="order-status chip chip-warn">
                      {orderStatusLabel(order)}
                    </span>
                  </div>
                  <strong className="order-cost">
                    {formatInr(order.total_paise)}
                  </strong>
                </div>

                <dl className="order-grid">
                  <div>
                    <dt>Camp</dt>
                    <dd>
                      {order.camp_id} · {campName(order.camp_id)}
                    </dd>
                  </div>
                  <div>
                    <dt>Supplier</dt>
                    <dd>
                      {order.supplier_id} · {supplierName(order.supplier_id)}
                    </dd>
                  </div>
                  <div>
                    <dt>Items</dt>
                    <dd>{formatItems(order.items)}</dd>
                  </div>
                  <div>
                    <dt>State</dt>
                    <dd>{orderStatusLabel(order)}</dd>
                  </div>
                </dl>

                {aboveThreshold ? (
                  <p className="approval-note">
                    Above the {formatInr(threshold)} approval threshold.
                  </p>
                ) : null}
                {order.hold_reason ? (
                  <p className="approval-note">Hold: {order.hold_reason}</p>
                ) : null}

                {replay || !interactive ? (
                  <p className="approval-readonly">
                    {replay
                      ? "Recorded replay is read-only. Approval actions are disabled."
                      : "Approval actions require an interactive run mode."}
                  </p>
                ) : rejecting ? (
                  <div className="approval-confirm" role="group" aria-label="Confirm rejection">
                    <p>Rejecting releases held stock and is terminal. Confirm?</p>
                    <div className="button-row">
                      <button
                        type="button"
                        className="button button-danger"
                        disabled={!permissions.reject || approvalPending}
                        onClick={() => {
                          setConfirmReject(null);
                          onReject(order.order_id);
                        }}
                      >
                        Confirm reject
                      </button>
                      <button
                        type="button"
                        className="button"
                        onClick={() => {
                          setConfirmReject(null);
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="button-row">
                    <button
                      type="button"
                      className="button button-primary"
                      disabled={!permissions.approve || approvalPending}
                      onClick={() => {
                        setConfirmReject(null);
                        onApprove(order.order_id);
                      }}
                      title={
                        permissions.approve
                          ? "Approve this order for placement"
                          : (permissions.reason ?? "Approval is unavailable.")
                      }
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="button button-danger-outline"
                      disabled={!permissions.reject || approvalPending}
                      onClick={() => {
                        setConfirmReject(order.order_id);
                      }}
                      title={
                        permissions.reject
                          ? "Reject this order after confirmation"
                          : (permissions.reason ?? "Rejection is unavailable.")
                      }
                    >
                      Reject
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {snapshot?.scenario_id === "S2" && interactive ? (
        <div className="scenario-action">
          <div>
            <strong>Add medical demand</strong>
            <p>
              Adds 60 medical kits to C02 for the approval extension.
              {expectedMedicalPaise !== null
                ? ` Expected quote ${formatInr(expectedMedicalPaise)}.`
                : ""}
            </p>
          </div>
          <button
            type="button"
            className="button button-small"
            onClick={onAddMedicalDemand}
            disabled={
              !permissions.addDemand ||
              medicalAccepted ||
              Boolean(state.pending.demand)
            }
            aria-busy={Boolean(state.pending.demand)}
            title={
              medicalAccepted
                ? "Medical demand was already accepted in this run"
                : permissions.addDemand
                  ? "Add 60 medical kits to C02"
                  : (permissions.mutationsReason ??
                    permissions.reason ??
                    "This action is unavailable.")
            }
          >
            {state.pending.demand
              ? "Adding…"
              : medicalAccepted
                ? "Demand added"
                : "Add medical demand"}
          </button>
        </div>
      ) : null}

      {allOrders.length > 0 ? (
        <details className="orders-details">
          <summary>All orders ({allOrders.length})</summary>
          <ul>
            {allOrders.map((order) => (
              <li key={order.order_id}>
                <span className="mono" title={order.order_id}>
                  {shortId(order.order_id)}
                </span>
                <span>{orderStatusLabel(order)}</span>
                <span>{formatItems(order.items, { withUnits: false })}</span>
                <span>{formatInr(order.total_paise)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
