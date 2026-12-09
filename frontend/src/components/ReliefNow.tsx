import { useMemo } from "react";
import type { Camp, Vehicle } from "../api/types";
import type { DashboardState } from "../state/dashboardReducer";
import type { RoadIndex, RoadStatus } from "../lib/roads";
import { formatEta, formatItems, formatPercent, formatSimClock, SKU_META } from "../lib/format";
import { edgeKey } from "../lib/edges";
import type { Sku } from "../api/types";
import {
  FloatingCard,
  KpiTile,
  MiniBars,
  Pill,
  ProgressBar,
  RingGauge,
  SectionLabel,
  type Tone,
} from "./ui/primitives";

function campCoverage(camp: Camp): number {
  const demand = camp.demand ?? {};
  const delivered = camp.delivered ?? {};
  const ratios = Object.entries(demand)
    .filter(([, quantity]) => (quantity ?? 0) > 0)
    .map(([item, quantity]) => {
      const done = delivered[item as keyof typeof delivered] ?? 0;
      return Math.min(1, done / (quantity as number));
    });
  if (ratios.length === 0) {
    return 0;
  }
  return ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length;
}

function coverageTone(coverage: number): Tone {
  if (coverage >= 0.999) {
    return "ok";
  }
  if (coverage >= 0.6) {
    return "warn";
  }
  return "error";
}

export function ReliefNow({
  state,
  onReviewApprovals,
}: {
  state: DashboardState;
  onReviewApprovals: () => void;
}) {
  const snapshot = state.snapshot;
  const vehicles = snapshot?.vehicles ?? [];
  const inTransit = vehicles.filter((vehicle) => vehicle.status === "en_route");
  const held = vehicles.filter((vehicle) => vehicle.status === "held");
  const broken = vehicles.filter((vehicle) => vehicle.status === "broken");
  const camps = snapshot?.camps ?? [];
  const pendingApprovals = (snapshot?.orders ?? []).filter(
    (order) => order.status === "pending_approval",
  );
  const blocked = useMemo(
    () =>
      (snapshot?.hazards ?? []).reduce(
        (count, hazard) => count + (hazard.edges?.length ?? 0),
        0,
      ),
    [snapshot?.hazards],
  );
  const replay = snapshot?.mode === "replay";
  const coverage = useMemo(
    () =>
      camps
        .map((camp) => ({ camp, value: campCoverage(camp) }))
        .sort((a, b) => a.value - b.value),
    [camps],
  );

  const alert = replay
    ? { tone: "info" as Tone, title: "Recorded log", detail: "Read-only playback" }
    : pendingApprovals.length > 0
      ? {
          tone: "warn" as Tone,
          title: `${pendingApprovals.length} order${pendingApprovals.length === 1 ? "" : "s"} awaiting approval`,
          detail: "Review",
        }
      : broken.length > 0
        ? {
            tone: "error" as Tone,
            title: `${broken.length} truck${broken.length === 1 ? "" : "s"} broken down`,
            detail: "Fleet view",
          }
        : blocked > 0
          ? {
              tone: "warn" as Tone,
              title: `${blocked} closure${blocked === 1 ? "" : "s"} active`,
              detail: "Rerouted",
            }
          : {
              tone: "ok" as Tone,
              title: "All clear",
              detail: "Corridor open",
            };

  return (
    <FloatingCard label="Relief now" className="relief-card">
      <div className="card-head">
        <div>
          <SectionLabel>Relief now</SectionLabel>
          <p className="card-sub">
            {snapshot?.run_id
              ? `${vehicles.length} trucks · ${camps.length} camps`
              : "Awaiting start"}
          </p>
        </div>
        <Pill tone={snapshot?.run_id ? "ok" : "idle"}>
          {snapshot?.run_id ? formatSimClock(snapshot.sim_time_ms) : "idle"}
        </Pill>
      </div>

      <div className="kpi-grid">
        <KpiTile
          label="In transit"
          value={inTransit.length}
          tone={inTransit.length > 0 ? "info" : "idle"}
        />
        <KpiTile
          label="Held"
          value={held.length}
          tone={held.length > 0 ? "warn" : "idle"}
        />
        <KpiTile
          label="Breakdown"
          value={broken.length}
          tone={broken.length > 0 ? "error" : "idle"}
        />
      </div>

      <div className="coverage-block">
        <div className="coverage-head">
          <SectionLabel>Camp coverage</SectionLabel>
          <span className="coverage-total">
            {camps.length > 0
              ? `${coverage.filter((entry) => entry.value >= 0.999).length}/${camps.length} served`
              : "—"}
          </span>
        </div>
        <ul className="coverage-list" aria-label="Camp coverage">
          {coverage.length === 0 ? (
            <li className="coverage-empty">Start a scenario to see camp demand.</li>
          ) : (
            coverage.map(({ camp, value }) => {
              const tone = coverageTone(value);
              return (
                <li key={camp.camp_id} className="coverage-row">
                  <span className="coverage-name" title={camp.name ?? camp.camp_id}>
                    {camp.name ?? camp.camp_id}
                  </span>
                  <ProgressBar
                    value={value}
                    tone={tone}
                    label={`${camp.name ?? camp.camp_id} coverage`}
                  />
                  <span className={`coverage-value coverage-${tone}`}>
                    {formatPercent(value * 100)}
                  </span>
                </li>
              );
            })
          )}
        </ul>
      </div>

      <button
        type="button"
        className={`alert-strip alert-${alert.tone}`}
        onClick={onReviewApprovals}
        title={alert.detail}
      >
        <span className="alert-icon" aria-hidden="true">
          {alert.tone === "ok" ? "✓" : alert.tone === "info" ? "▶" : "!"}
        </span>
        <span className="alert-copy">
          <strong>{alert.title}</strong>
          <span>{alert.detail}</span>
        </span>
      </button>
    </FloatingCard>
  );
}

export function EntityCard({
  state,
  roads,
  selectedEdge,
  selectedStatus,
  selectedVehicleId,
  selectedCampId,
  onFlood,
  onClear,
}: {
  state: DashboardState;
  roads: RoadIndex;
  selectedEdge: [number, number, number] | null;
  selectedStatus: RoadStatus | null;
  selectedVehicleId: string | null;
  selectedCampId: string | null;
  onFlood: (edge: [number, number, number]) => void;
  onClear: () => void;
}) {
  const snapshot = state.snapshot;
  const routeByVehicle = useMemo(
    () =>
      new Map(
        (snapshot?.routes ?? []).map((route) => [route.vehicle_id ?? "", route]),
      ),
    [snapshot?.routes],
  );
  const selectedVehicle: Vehicle | null =
    (snapshot?.vehicles ?? []).find(
      (vehicle) => vehicle.vehicle_id === selectedVehicleId,
    ) ??
    (!selectedEdge
      ? ((snapshot?.vehicles ?? []).find(
          (vehicle) => vehicle.status === "en_route",
        ) ?? null)
      : null);
  const selectedCamp: Camp | null =
    (snapshot?.camps ?? []).find((camp) => camp.camp_id === selectedCampId) ??
    null;

  const vehicleRoute = selectedVehicle
    ? (routeByVehicle.get(selectedVehicle.vehicle_id) ?? null)
    : null;


  const decisions = state.decisions.slice(-6);
  const gaps = decisions.map((decision, index) => {
    const current = decision.sim_time_ms ?? 0;
    const previous = index > 0 ? (decisions[index - 1]?.sim_time_ms ?? 0) : current;
    return Math.max(0, current - previous);
  });
  const labels = decisions.map((decision) => formatSimClock(decision.sim_time_ms));

  if (selectedEdge) {
    const road = roads.byKey.get(edgeKey(selectedEdge));
    const routesOnEdge = (snapshot?.routes ?? []).filter((route) =>
      (route.edges ?? []).some(
        (edge) =>
          edge[0] === selectedEdge[0] &&
          edge[1] === selectedEdge[1] &&
          edge[2] === selectedEdge[2],
      ),
    );
    const eta = routesOnEdge.find((route) => route.eta_ms !== null)?.eta_ms ?? null;
    const statusLabel =
      selectedStatus === "active"
        ? "Active route"
        : selectedStatus === "previous"
          ? "Previous route"
          : selectedStatus === "blocked"
            ? "Blocked"
            : selectedStatus === "risk"
              ? "High risk"
              : selectedStatus === "caution"
                ? "Caution"
                : "Open";
    const tone: Tone =
      selectedStatus === "blocked"
        ? "error"
        : selectedStatus === "risk"
          ? "warn"
          : selectedStatus === "active"
            ? "info"
            : "idle";
    return (
      <FloatingCard label="Selected road" className="entity-card">
        <div className="card-head">
          <div>
            <SectionLabel>Selected road</SectionLabel>
            <h2 className="entity-title">
              {road?.name?.trim() ? road.name : "Unnamed road"}
            </h2>
            <p className="card-sub">
              {selectedEdge.join(" · ")}
              {road?.bridge ? " · bridge" : ""}
              {road?.roadClass ? ` · ${road.roadClass}` : ""}
            </p>
          </div>
          <Pill tone={tone}>{statusLabel}</Pill>
        </div>

        <dl className="entity-stats">
          <div>
            <dt>Edge</dt>
            <dd className="mono">{selectedEdge.join(" · ")}</dd>
          </div>
          <div>
            <dt>Route ETA</dt>
            <dd>{eta !== null ? formatEta(eta) : "—"}</dd>
          </div>
        </dl>

        <p className="entity-note">
          Closures here are a simulated incident or operator action. They are not
          an observed road condition.
        </p>

        <div className="entity-actions">
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              onFlood(selectedEdge);
            }}
            disabled={Boolean(state.pending.flood) || selectedStatus === "blocked"}
            aria-busy={Boolean(state.pending.flood)}
          >
            {selectedStatus === "blocked" ? "Road blocked" : "Flood this road"}
          </button>
          <button type="button" className="button" onClick={onClear}>
            Clear
          </button>
        </div>
      </FloatingCard>
    );
  }

  if (selectedCamp) {
    const value = campCoverage(selectedCamp);
    const tone = coverageTone(value);
    const demand = selectedCamp.demand ?? {};
    const delivered = selectedCamp.delivered ?? {};
    return (
      <FloatingCard label="Selected camp" className="entity-card">
        <div className="card-head">
          <div>
            <SectionLabel>Selected camp</SectionLabel>
            <h2 className="entity-title">{selectedCamp.name ?? selectedCamp.camp_id}</h2>
            <p className="card-sub">
              {selectedCamp.camp_id} · priority P{selectedCamp.priority ?? "?"}
            </p>
          </div>
          <Pill tone={tone}>{formatPercent(value * 100)} covered</Pill>
        </div>

        <div className="entity-body">
          <RingGauge
            value={value}
            label="Camp demand fulfilled"
            caption={`${selectedCamp.camp_id} demand coverage`}
            tone={tone}
            size={62}
          />
          <ul className="entity-items">
            {Object.entries(demand).length === 0 ? (
              <li className="entity-note">No demand recorded.</li>
            ) : (
              Object.entries(demand).map(([item, quantity]) => {
                const meta = SKU_META[item as Sku];
                const done = delivered[item as keyof typeof delivered] ?? 0;
                return (
                  <li key={item}>
                    <span>{meta?.label ?? item.replaceAll("_", " ")}</span>
                    <strong>
                      {done}/{quantity} {meta?.unit ?? "units"}
                    </strong>
                  </li>
                );
              })
            )}
          </ul>
        </div>
        <div className="entity-actions">
          <button type="button" className="button" onClick={onClear}>
            Clear selection
          </button>
        </div>
      </FloatingCard>
    );
  }

  if (!selectedVehicle) {
    return (
      <FloatingCard label="Fleet detail" className="entity-card">
        <div className="card-head">
          <div>
            <SectionLabel>Fleet detail</SectionLabel>
            <h2 className="entity-title">Select a truck or road</h2>
          </div>
        </div>
        <p className="entity-note">
          Click a truck, camp or road on the map, or search above. The selected
          entity shows its live delivery detail here.
        </p>
      </FloatingCard>
    );
  }

  const vehicle = selectedVehicle;
  const route = vehicleRoute;
  const capacity = vehicle.capacity ?? {};
  const cargo = vehicle.cargo ?? {};
  const capacityTotal = Object.values(capacity).reduce(
    (sum, quantity) => sum + (quantity ?? 0),
    0,
  );
  const cargoTotal = Object.values(cargo).reduce(
    (sum, quantity) => sum + (quantity ?? 0),
    0,
  );
  const load = capacityTotal > 0 ? Math.min(1, cargoTotal / capacityTotal) : 0;
  const statusTone: Tone =
    vehicle.status === "en_route"
      ? "info"
      : vehicle.status === "held"
        ? "warn"
        : vehicle.status === "broken"
          ? "error"
          : "idle";

  return (
    <FloatingCard label="Selected truck" className="entity-card">
      <div className="card-head">
        <div>
          <SectionLabel>Selected truck</SectionLabel>
          <h2 className="entity-title">{vehicle.vehicle_id}</h2>
          <p className="card-sub">
            {(vehicle.status ?? "unknown").replaceAll("_", " ")}
            {vehicle.name ? ` · ${vehicle.name}` : ""}
          </p>
        </div>
        <Pill tone={statusTone}>{vehicle.status ?? "unknown"}</Pill>
      </div>

      <div className="entity-body">
        <RingGauge
          value={load}
          label="Cargo load"
          caption={`${cargoTotal} of ${capacityTotal} units`}
          tone={statusTone}
          size={62}
        />
        <dl className="entity-stats entity-stats-compact">
          <div>
            <dt>ETA</dt>
            <dd>{formatEta(route?.eta_ms ?? null)}</dd>
          </div>
          <div>
            <dt>Route distance</dt>
            <dd>
              {route?.distance_m !== null && route?.distance_m !== undefined
                ? `${(route.distance_m / 1000).toFixed(1)} km`
                : "—"}
            </dd>
          </div>
          <div>
            <dt>Cargo</dt>
            <dd>{formatItems(vehicle.cargo)}</dd>
          </div>
          <div>
            <dt>Route</dt>
            <dd>{route ? `${route.edges?.length ?? 0} edges` : "Not assigned"}</dd>
          </div>
        </dl>
      </div>

      <div className="mini-block">
        <SectionLabel>Last 6 decisions</SectionLabel>
        <MiniBars
          values={gaps}
          labels={labels}
          activeIndex={gaps.length > 0 ? gaps.length - 1 : undefined}
          label="Simulated seconds between the last six decisions"
        />
      </div>

      <div className="entity-actions">
        <button type="button" className="button" onClick={onClear}>
          Clear selection
        </button>
      </div>
    </FloatingCard>
  );
}
