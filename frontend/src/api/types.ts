export const SCHEMA_VERSION = 1;

export const SKUS = [
  "drinking_water",
  "food_kits",
  "medical_kits",
  "blankets",
] as const;

export type Sku = (typeof SKUS)[number];

export type EdgeRef = [number, number, number];

export type RunMode =
  | "live_groq"
  | "live_deepseek"
  | "live_gemini"
  | "offline_sim"
  | "replay";

export type RunStatus = "paused" | "running" | "completed";

export type SimulationSpeed = 1 | 5 | 20;

export type DecisionSource = "llm" | "fallback" | "rule";

export type ProviderId = "groq" | "command_code" | "gemini";

export type OrderStatus =
  | "pending_approval"
  | "placed"
  | "dispatched"
  | "delivered"
  | "rejected"
  | "held"
  | "cancelled";

export type VehicleStatus =
  | "available"
  | "reserved"
  | "en_route"
  | "held"
  | "broken";

export type HazardSeverity = "caution" | "danger" | "blocked";

export type HazardSource = "weather_inference" | "scenario" | "operator";

export type Items = Partial<Record<Sku, number>>;

export type LonLat = [number, number];

export interface Vehicle {
  vehicle_id: string;
  name?: string | null;
  depot_node_id?: number | null;
  node_id?: number | null;
  edge?: EdgeRef | null;
  offset_mm?: number | null;
  speed_kph?: number | null;
  capacity?: Items | null;
  cargo?: Items | null;
  status?: VehicleStatus | string | null;
  route_id?: string | null;
  order_id?: string | null;
  revision?: number;
  simulated?: boolean;
  position?: LonLat | null;
}

export interface Supplier {
  supplier_id: string;
  name?: string | null;
  node_id?: number | null;
  stock?: Items | null;
  reserved?: Items | null;
  unit_price_paise?: Partial<Record<Sku, number>> | null;
  revision?: number;
  simulated?: boolean;
  position?: LonLat | null;
}

export interface Camp {
  camp_id: string;
  name?: string | null;
  node_id?: number | null;
  population?: number | null;
  priority?: 1 | 2 | 3 | number | null;
  demand?: Items | null;
  delivered?: Items | null;
  revision?: number;
  simulated?: boolean;
  position?: LonLat | null;
}

export interface Hazard {
  hazard_id: string;
  severity: HazardSeverity | string;
  source: HazardSource | string;
  geometry?: unknown;
  edges?: EdgeRef[] | null;
  sample_id?: string | null;
  sim_time_ms?: number | null;
  simulated?: boolean;
}

export interface Route {
  route_id: string;
  request_id?: string;
  vehicle_id?: string;
  start_node?: number | null;
  end_node?: number | null;
  edges?: EdgeRef[] | null;
  distance_m?: number | null;
  eta_ms?: number | null;
  risk_ms?: number | null;
  graph_revision?: number | null;
  status?: "active" | "invalidated" | "completed" | string;
}

export interface Order {
  order_id: string;
  camp_id: string;
  supplier_id: string;
  vehicle_id?: string | null;
  reservation_id?: string | null;
  items?: Items | null;
  total_paise?: number | null;
  status?: OrderStatus | string;
  hold_reason?: string | null;
  revision?: number;
}

export interface Decision {
  decision_id: string;
  run_id?: string;
  sim_time_ms?: number;
  agent: string;
  action: string;
  inputs_summary?: string | null;
  rationale?: string | null;
  alternatives_considered?: string[] | null;
  outcome?: string | null;
  source: DecisionSource | string;
  provider?: ProviderId | string | null;
  model_id?: string | null;
  causation_id?: string | null;
}

export interface WeatherSample {
  sample_id?: string | null;
  observed_at?: string | null;
  valid_at?: string | null;
  position?: LonLat | null;
  precipitation_mm?: number | null;
  precipitation_probability_pct?: number | null;
  wind_kph?: number | null;
  source?: "live" | "cached" | "fixture" | string | null;
}

export interface ProvenanceInfo {
  weather?: WeatherSample | null;
  graph?: {
    graph_id?: string | null;
    source?: string | null;
    extracted_at?: string | null;
    attribution?: string | null;
  } | null;
  attribution?: string | string[] | null;
}

export interface ProviderReadinessEntry {
  available?: boolean;
  configured?: boolean;
  reason?: string | null;
  model_id?: string | null;
}

export type ProviderReadiness = Record<string, ProviderReadinessEntry | boolean>;

export interface ModeAvailability {
  mode: RunMode;
  available: boolean;
  reason?: string | null;
}

export interface Snapshot {
  schema_version: number;
  run_id: string | null;
  last_seq: number;
  scenario_id: string | null;
  mode: RunMode | null;
  seed: number | null;
  graph_id: string | null;
  sim_time_ms: number;
  status: RunStatus | null;
  speed: SimulationSpeed;
  vehicles: Vehicle[];
  suppliers: Supplier[];
  camps: Camp[];
  hazards: Hazard[];
  routes: Route[];
  orders: Order[];
  weather: WeatherSample | null;
  provenance: ProvenanceInfo | null;
  provider_readiness: ProviderReadiness;
  available_modes: ModeAvailability[];
  approval_threshold_paise: number;
  paused_reason?: string | null;
  decisions_summary?: Record<string, number> | null;
  metrics_cursor?: number | null;
}

export interface Receipt {
  run_id: string;
  accepted_seq: number;
  event_id: string;
}

export interface DecisionsResponse {
  run_id: string;
  items: Decision[];
  next_after_seq: number | null;
}

export interface MetricsItem {
  item: Sku | string;
  unit?: string | null;
  demand_quantity?: number | null;
  delivered_quantity?: number | null;
  unmet_quantity?: number | null;
  fulfilment_pct?: number | null;
  weighted_fulfilment_pct?: number | null;
}

export interface ComparisonSide {
  projected_fulfilment_pct?: number | null;
  projected_weighted_fulfilment_pct?: number | null;
  avg_eta_ms?: number | null;
  max_eta_ms?: number | null;
  objective?: number | null;
  infeasible_order_count?: number | null;
}

export interface MetricsComparison {
  capture_sim_time_ms?: number | null;
  deadline_sim_time_ms?: number | null;
  before?: ComparisonSide | null;
  after?: ComparisonSide | null;
  fulfilment_delta_pp?: number | null;
}

export interface MetricsCurrent {
  items?: MetricsItem[] | null;
  fulfilment_pct?: number | null;
  weighted_fulfilment_pct?: number | null;
  avg_eta_ms?: number | null;
  max_eta_ms?: number | null;
  held_order_count?: number | null;
  replan_count?: number | null;
  hazard_reroute_count?: number | null;
  last_replan_sim_ms?: number | null;
  max_replan_sim_ms?: number | null;
  last_replan_wall_ms?: number | null;
  max_replan_wall_ms?: number | null;
  orders_placed?: number | null;
  orders_approved?: number | null;
  llm_attempts?: number | null;
  llm_valid_responses?: number | null;
  fallback_decisions?: number | null;
}

export interface MetricsPayload {
  run_id: string;
  sim_time_ms?: number | null;
  current?: MetricsCurrent | null;
  comparison?: MetricsComparison | null;
}

export interface RoadFeatureProperties {
  edge?: unknown;
  name?: string | null;
  road_class?: string | null;
  bridge?: boolean | null;
  length_m?: number | null;
  travel_time_ms?: number | null;
  status?: string | null;
  risk_bps?: number | null;
  hazard_ids?: string[] | null;
  attribution?: string | string[] | null;
  [key: string]: unknown;
}

export interface RoadFeature {
  type: "Feature";
  geometry:
    | { type: "LineString"; coordinates: LonLat[] }
    | { type: string; coordinates: unknown }
    | null;
  properties: RoadFeatureProperties;
}

export interface RoadCollection {
  type: "FeatureCollection";
  features: RoadFeature[];
  attribution?: string | string[] | null;
  [key: string]: unknown;
}

export interface EventEnvelope {
  event_id: string;
  seq: number;
  run_id: string;
  sim_time_ms: number;
  type: string;
  schema_version: number;
  causation_id?: string | null;
  payload?: Record<string, unknown> | null;
}

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

export interface ApiErrorInfo {
  code: string;
  message: string;
  status?: number;
  details?: unknown;
  hint?: string;
}

export type ConnectionState =
  | "idle"
  | "connecting"
  | "live"
  | "reconnecting"
  | "offline";
