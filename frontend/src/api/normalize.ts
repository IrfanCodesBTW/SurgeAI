import type {
  Camp,
  ComparisonSide,
  Decision,
  DecisionsResponse,
  EventEnvelope,
  Hazard,
  Items,
  MetricsPayload,
  ModeAvailability,
  Order,
  ProviderReadiness,
  RoadCollection,
  RoadFeature,
  Route,
  RunMode,
  RunStatus,
  SimulationSpeed,
  Snapshot,
  Supplier,
  Vehicle,
  WeatherSample,
  ProvenanceInfo,
} from "./types";
import { SKUS, type Sku } from "./types";
import { parseEdge } from "../lib/edges";

type UnknownRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function asInteger(value: unknown, fallback = 0): number {
  const numeric = asNumber(value);
  return numeric === null ? fallback : Math.trunc(numeric);
}

function asNonNegativeInteger(value: unknown, fallback = 0): number {
  return Math.max(0, asInteger(value, fallback));
}

function normalizeItems(value: unknown): Items {
  const items: Items = {};
  if (!isRecord(value)) {
    return items;
  }
  for (const sku of SKUS) {
    const quantity = asNumber(value[sku]);
    if (quantity !== null) {
      items[sku] = Math.max(0, Math.trunc(quantity));
    }
  }
  return items;
}

function normalizePosition(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length < 2) {
    return null;
  }
  const lon = asNumber(value[0]);
  const lat = asNumber(value[1]);
  return lon === null || lat === null ? null : [lon, lat];
}

function normalizeVehicle(value: unknown): Vehicle | null {
  if (!isRecord(value)) {
    return null;
  }
  const vehicleId = asString(value.vehicle_id) ?? asString(value.vehicleId);
  if (!vehicleId) {
    return null;
  }
  return {
    ...(value as unknown as Vehicle),
    vehicle_id: vehicleId,
    node_id: asNumber(value.node_id),
    edge: parseEdge(value.edge),
    offset_mm: asNumber(value.offset_mm),
    capacity: normalizeItems(value.capacity),
    cargo: normalizeItems(value.cargo),
    position: normalizePosition(value.position),
    status: asString(value.status),
  };
}

function normalizeSupplier(value: unknown): Supplier | null {
  if (!isRecord(value)) {
    return null;
  }
  const supplierId = asString(value.supplier_id);
  if (!supplierId) {
    return null;
  }
  return {
    ...(value as unknown as Supplier),
    supplier_id: supplierId,
    node_id: asNumber(value.node_id),
    stock: normalizeItems(value.stock),
    reserved: normalizeItems(value.reserved),
    position: normalizePosition(value.position),
  };
}

function normalizeCamp(value: unknown): Camp | null {
  if (!isRecord(value)) {
    return null;
  }
  const campId = asString(value.camp_id);
  if (!campId) {
    return null;
  }
  const priority = asNumber(value.priority);
  return {
    ...(value as unknown as Camp),
    camp_id: campId,
    node_id: asNumber(value.node_id),
    priority: priority === null ? null : Math.trunc(priority),
    demand: normalizeItems(value.demand),
    delivered: normalizeItems(value.delivered),
    position: normalizePosition(value.position),
  };
}

function normalizeHazard(value: unknown): Hazard | null {
  if (!isRecord(value)) {
    return null;
  }
  const hazardId = asString(value.hazard_id) ?? asString(value.hazardId);
  const severity = asString(value.severity);
  if (!hazardId || !severity) {
    return null;
  }
  return {
    ...(value as unknown as Hazard),
    hazard_id: hazardId,
    severity,
    source: asString(value.source) ?? "operator",
    geometry: value.geometry ?? null,
    edges: asArray(value.edges)
      .map((edge) => parseEdge(edge))
      .filter((edge): edge is [number, number, number] => edge !== null),
  };
}

function normalizeRoute(value: unknown): Route | null {
  if (!isRecord(value)) {
    return null;
  }
  const routeId = asString(value.route_id);
  if (!routeId) {
    return null;
  }
  return {
    ...(value as unknown as Route),
    route_id: routeId,
    edges: asArray(value.edges)
      .map((edge) => parseEdge(edge))
      .filter((edge): edge is [number, number, number] => edge !== null),
    eta_ms: asNumber(value.eta_ms),
    distance_m: asNumber(value.distance_m),
    risk_ms: asNumber(value.risk_ms),
  };
}

function normalizeOrder(value: unknown): Order | null {
  if (!isRecord(value)) {
    return null;
  }
  const orderId = asString(value.order_id);
  if (!orderId) {
    return null;
  }
  return {
    ...(value as unknown as Order),
    order_id: orderId,
    camp_id: asString(value.camp_id) ?? "",
    supplier_id: asString(value.supplier_id) ?? "",
    items: normalizeItems(value.items),
    total_paise: asNumber(value.total_paise),
    status: asString(value.status) ?? "pending_approval",
    hold_reason: asString(value.hold_reason),
  };
}

export function normalizeDecision(value: unknown): Decision | null {
  if (!isRecord(value)) {
    return null;
  }
  const decisionId = asString(value.decision_id);
  const agent = asString(value.agent);
  const action = asString(value.action);
  const source = asString(value.source);
  if (!decisionId || !agent || !action || !source) {
    return null;
  }
  return {
    ...(value as unknown as Decision),
    decision_id: decisionId,
    agent,
    action,
    source,
    provider: asString(value.provider),
    model_id: asString(value.model_id),
    sim_time_ms: asNonNegativeInteger(value.sim_time_ms),
    alternatives_considered: asArray(value.alternatives_considered).filter(
      (item): item is string => typeof item === "string",
    ),
  };
}

function normalizeWeather(value: unknown): WeatherSample | null {
  if (!isRecord(value)) {
    return null;
  }
  return {
    sample_id: asString(value.sample_id),
    observed_at: asString(value.observed_at),
    valid_at: asString(value.valid_at),
    position: normalizePosition(value.position),
    precipitation_mm: asNumber(value.precipitation_mm),
    precipitation_probability_pct: asNumber(
      value.precipitation_probability_pct,
    ),
    wind_kph: asNumber(value.wind_kph),
    source: asString(value.source),
  };
}

function normalizeProvenance(value: unknown): ProvenanceInfo | null {
  if (!isRecord(value)) {
    return null;
  }
  const graph = isRecord(value.graph)
    ? {
        graph_id: asString(value.graph.graph_id),
        source: asString(value.graph.source),
        extracted_at: asString(value.graph.extracted_at),
        attribution: asString(value.graph.attribution),
      }
    : null;
  const attribution = value.attribution;
  return {
    weather: normalizeWeather(value.weather),
    graph,
    attribution:
      typeof attribution === "string" || Array.isArray(attribution)
        ? (attribution as string | string[])
        : null,
  };
}

function normalizeReadiness(value: unknown): ProviderReadiness {
  if (!isRecord(value)) {
    return {};
  }
  const readiness: ProviderReadiness = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "boolean") {
      readiness[key] = entry;
    } else if (isRecord(entry)) {
      readiness[key] = {
        available: asBoolean(entry.available) ?? undefined,
        configured: asBoolean(entry.configured) ?? undefined,
        reason: asString(entry.reason),
        model_id: asString(entry.model_id),
      };
    }
  }
  return readiness;
}

const RUN_MODES: RunMode[] = [
  "live_groq",
  "live_deepseek",
  "live_gemini",
  "offline_sim",
  "replay",
];

const RUN_STATUSES: RunStatus[] = ["paused", "running", "completed"];

export function normalizeMode(value: unknown): RunMode | null {
  return typeof value === "string" && RUN_MODES.includes(value as RunMode)
    ? (value as RunMode)
    : null;
}

function normalizeAvailableModes(value: unknown): ModeAvailability[] {
  return asArray(value)
    .map((entry): ModeAvailability | null => {
      if (typeof entry === "string") {
        const mode = normalizeMode(entry);
        return mode ? { mode, available: true, reason: null } : null;
      }
      if (!isRecord(entry)) {
        return null;
      }
      const mode = normalizeMode(entry.mode);
      if (!mode) {
        return null;
      }
      return {
        mode,
        available: asBoolean(entry.available) ?? true,
        reason: asString(entry.reason),
      };
    })
    .filter((entry): entry is ModeAvailability => entry !== null);
}

function normalizeSpeed(value: unknown): SimulationSpeed {
  return value === 5 || value === 20 ? value : 1;
}

export function normalizeSnapshot(value: unknown): Snapshot {
  const raw = isRecord(value) ? value : {};
  const provenance = normalizeProvenance(raw.provenance);
  const weather = normalizeWeather(raw.weather) ?? provenance?.weather ?? null;
  const statusValue = asString(raw.status);

  return {
    schema_version: asInteger(raw.schema_version, 1),
    run_id: asString(raw.run_id),
    last_seq: asNonNegativeInteger(raw.last_seq),
    scenario_id: asString(raw.scenario_id),
    mode: normalizeMode(raw.mode),
    seed: asNumber(raw.seed),
    graph_id: asString(raw.graph_id),
    sim_time_ms: asNonNegativeInteger(raw.sim_time_ms),
    status:
      statusValue && RUN_STATUSES.includes(statusValue as RunStatus)
        ? (statusValue as RunStatus)
        : null,
    speed: normalizeSpeed(raw.speed),
    vehicles: asArray(raw.vehicles)
      .map(normalizeVehicle)
      .filter((item): item is Vehicle => item !== null),
    suppliers: asArray(raw.suppliers)
      .map(normalizeSupplier)
      .filter((item): item is Supplier => item !== null),
    camps: asArray(raw.camps)
      .map(normalizeCamp)
      .filter((item): item is Camp => item !== null),
    hazards: asArray(raw.hazards)
      .map(normalizeHazard)
      .filter((item): item is Hazard => item !== null),
    routes: asArray(raw.routes)
      .map(normalizeRoute)
      .filter((item): item is Route => item !== null),
    orders: asArray(raw.orders)
      .map(normalizeOrder)
      .filter((item): item is Order => item !== null),
    weather,
    provenance: provenance ?? (weather ? { weather } : null),
    provider_readiness: normalizeReadiness(raw.provider_readiness),
    available_modes: normalizeAvailableModes(raw.available_modes),
    approval_threshold_paise: asNonNegativeInteger(
      raw.approval_threshold_paise,
      5_000_000,
    ),
    paused_reason: asString(raw.paused_reason),
    decisions_summary: isRecord(raw.decisions_summary)
      ? (raw.decisions_summary as Record<string, number>)
      : null,
    metrics_cursor: asNumber(raw.metrics_cursor),
  };
}

export function normalizeDecisionsResponse(value: unknown): DecisionsResponse {
  const raw = isRecord(value) ? value : {};
  const items = asArray(raw.items)
    .map(normalizeDecision)
    .filter((item): item is Decision => item !== null)
    .sort(
      (a, b) =>
        (a.sim_time_ms ?? 0) - (b.sim_time_ms ?? 0) ||
        a.decision_id.localeCompare(b.decision_id),
    );
  return {
    run_id: asString(raw.run_id) ?? "",
    items,
    next_after_seq: asNumber(raw.next_after_seq),
  };
}

export function normalizeMetrics(value: unknown): MetricsPayload {
  const raw = isRecord(value) ? value : {};
  const normalizeSide = (side: unknown): ComparisonSide | null =>
    isRecord(side)
      ? {
          projected_fulfilment_pct: asNumber(side.projected_fulfilment_pct),
          projected_weighted_fulfilment_pct: asNumber(
            side.projected_weighted_fulfilment_pct,
          ),
          avg_eta_ms: asNumber(side.avg_eta_ms),
          max_eta_ms: asNumber(side.max_eta_ms),
          objective: asNumber(side.objective),
          infeasible_order_count: asNumber(side.infeasible_order_count),
        }
      : null;
  return {
    run_id: asString(raw.run_id) ?? "",
    sim_time_ms: asNumber(raw.sim_time_ms),
    current: isRecord(raw.current)
      ? {
          ...raw.current,
          items: asArray(raw.current.items)
            .filter(isRecord)
            .map((item) => ({
              item: asString(item.item) ?? "unknown",
              unit: asString(item.unit),
              demand_quantity: asNumber(item.demand_quantity),
              delivered_quantity: asNumber(item.delivered_quantity),
              unmet_quantity: asNumber(item.unmet_quantity),
              fulfilment_pct: asNumber(item.fulfilment_pct),
              weighted_fulfilment_pct: asNumber(
                item.weighted_fulfilment_pct,
              ),
            })),
        }
      : null,
    comparison: isRecord(raw.comparison)
      ? {
          capture_sim_time_ms: asNumber(raw.comparison.capture_sim_time_ms),
          deadline_sim_time_ms: asNumber(raw.comparison.deadline_sim_time_ms),
          before: normalizeSide(raw.comparison.before),
          after: normalizeSide(raw.comparison.after),
          fulfilment_delta_pp: asNumber(raw.comparison.fulfilment_delta_pp),
        }
      : null,
  };
}

function normalizeRoadFeature(value: unknown): RoadFeature | null {
  if (!isRecord(value) || value.type !== "Feature") {
    return null;
  }
  const properties = isRecord(value.properties) ? value.properties : {};
  if (!parseEdge(properties.edge)) {
    return null;
  }
  return {
    type: "Feature",
    geometry: isRecord(value.geometry)
      ? (value.geometry as RoadFeature["geometry"])
      : null,
    properties: properties as RoadFeature["properties"],
  };
}

export function normalizeRoadCollection(value: unknown): RoadCollection {
  const raw = isRecord(value) ? value : {};
  return {
    type: "FeatureCollection",
    features: asArray(raw.features)
      .map(normalizeRoadFeature)
      .filter((feature): feature is RoadFeature => feature !== null),
    attribution: (() => {
      const attribution = raw.attribution;
      return typeof attribution === "string" || Array.isArray(attribution)
        ? (attribution as string | string[])
        : null;
    })(),
    ...raw,
  };
}

export function parseEventEnvelope(
  value: unknown,
): EventEnvelope | null {
  if (!isRecord(value)) {
    return null;
  }
  const eventId = asString(value.event_id);
  const seq = asNumber(value.seq);
  const runId = asString(value.run_id);
  const type = asString(value.type);
  const schemaVersion = asNumber(value.schema_version);
  const simTime = asNumber(value.sim_time_ms);
  if (
    !eventId ||
    seq === null ||
    !Number.isInteger(seq) ||
    seq <= 0 ||
    !runId ||
    !type ||
    schemaVersion === null
  ) {
    return null;
  }
  return {
    event_id: eventId,
    seq,
    run_id: runId,
    sim_time_ms: simTime === null ? 0 : Math.max(0, Math.trunc(simTime)),
    type,
    schema_version: Math.trunc(schemaVersion),
    causation_id: asString(value.causation_id),
    payload: isRecord(value.payload) ? value.payload : null,
  };
}

export function normalizeSku(value: unknown): Sku | null {
  return typeof value === "string" && SKUS.includes(value as Sku)
    ? (value as Sku)
    : null;
}
