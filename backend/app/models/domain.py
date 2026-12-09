"""Runtime domain records shared by the API, simulation, and persistence."""

from __future__ import annotations

from typing import Annotated, Any

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

from app.models.enums import (
    SKUS,
    DecisionSource,
    EdgeStatus,
    HazardSource,
    OrderStatus,
    Priority,
    Provider,
    ReservationStatus,
    RouteStatus,
    RunMode,
    RunStatus,
    Severity,
    SimSpeed,
    Sku,
    VehicleStatus,
    WeatherSource,
)

Quantity = Annotated[int, Field(strict=True, ge=0)]
EdgeRef = tuple[int, int, int]
Point = tuple[float, float]


def _validate_items(value: dict[str, int]) -> dict[str, int]:
    unknown = set(value) - set(SKUS)
    if unknown:
        raise ValueError(f"unknown SKU keys: {sorted(unknown)}")
    if any(quantity < 0 for quantity in value.values()):
        raise ValueError("item quantities must be nonnegative")
    return value


Items = Annotated[dict[str, Quantity], AfterValidator(_validate_items)]


class DomainModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


def item_count(items: dict[str, int], sku: str) -> int:
    return int(items.get(sku, 0))


def positive_items(items: dict[str, int]) -> dict[str, int]:
    return {sku: int(value) for sku, value in items.items() if int(value) > 0}


class GraphRef(DomainModel):
    graph_id: str
    graph_sha256: str
    bbox: tuple[float, float, float, float]
    source: str
    extracted_at: str
    attribution: str
    graph_revision: int = Field(default=0, ge=0)


class RoadEdge(DomainModel):
    edge: EdgeRef
    length_m: Annotated[float, Field(ge=0)]
    travel_time_ms: Quantity
    geometry: list[Point] = Field(default_factory=list)
    status: EdgeStatus = "open"
    risk_bps: Annotated[int, Field(ge=0, le=10_000)] = 0
    hazard_ids: list[str] = Field(default_factory=list)


class WeatherObservation(DomainModel):
    sample_id: str
    observed_at: str
    valid_at: str
    position: Point
    precipitation_mm: Annotated[float, Field(ge=0)]
    precipitation_probability_pct: Annotated[int, Field(ge=0, le=100)]
    wind_kph: Annotated[float, Field(ge=0)]
    source: WeatherSource
    age_ms: Quantity = 0


class Hazard(DomainModel):
    hazard_id: str
    severity: Severity
    source: HazardSource
    geometry: list[Point] | None = None
    edges: list[EdgeRef] = Field(default_factory=list)
    sample_id: str | None = None
    sim_time_ms: Quantity
    simulated: bool = True


class Supplier(DomainModel):
    supplier_id: str
    name: str
    node_id: int
    stock: Items
    reserved: Items
    unit_price_paise: Items
    revision: Quantity = 0
    simulated: bool = True

    @model_validator(mode="after")
    def validate_inventory(self) -> Supplier:
        for sku, reserved in self.reserved.items():
            if reserved > item_count(self.stock, sku):
                raise ValueError(f"reserved {sku} exceeds stock")
        return self

    def available(self, sku: str) -> int:
        return max(0, item_count(self.stock, sku) - item_count(self.reserved, sku))


class Camp(DomainModel):
    camp_id: str
    name: str
    node_id: int
    population: Quantity
    priority: Priority
    demand: Items
    delivered: Items
    revision: Quantity = 0
    simulated: bool = True

    @model_validator(mode="after")
    def validate_delivered(self) -> Camp:
        for sku, delivered in self.delivered.items():
            if delivered > item_count(self.demand, sku):
                raise ValueError(f"delivered {sku} exceeds demand")
        return self


class Vehicle(DomainModel):
    vehicle_id: str
    name: str
    depot_node_id: int
    node_id: int | None = None
    edge: EdgeRef | None = None
    offset_mm: Quantity = 0
    speed_kph: Annotated[float, Field(gt=0)] = 35
    capacity: Items
    cargo: Items
    status: VehicleStatus = "available"
    route_id: str | None = None
    order_id: str | None = None
    revision: Quantity = 0
    simulated: bool = True

    @model_validator(mode="after")
    def validate_cargo(self) -> Vehicle:
        for sku, cargo in self.cargo.items():
            if cargo > item_count(self.capacity, sku):
                raise ValueError(f"cargo {sku} exceeds capacity")
        return self


class Reservation(DomainModel):
    reservation_id: str
    order_id: str
    supplier_id: str
    items: Items
    status: ReservationStatus = "reserved"
    revision: Quantity = 0


class Quote(DomainModel):
    quote_id: str
    request_id: str
    supplier_id: str
    camp_id: str
    items: Items
    unit_price_paise: Items
    total_paise: Quantity
    supplier_revision: Quantity


class Order(DomainModel):
    order_id: str
    camp_id: str
    supplier_id: str
    vehicle_id: str | None = None
    reservation_id: str
    items: Items
    total_paise: Quantity
    status: OrderStatus
    hold_reason: str | None = None
    revision: Quantity = 0


class Route(DomainModel):
    route_id: str
    request_id: str
    vehicle_id: str
    start_node: int
    end_node: int
    edges: list[EdgeRef]
    distance_m: Annotated[float, Field(ge=0)]
    eta_ms: Quantity
    risk_ms: Quantity = 0
    graph_revision: Quantity = 0
    status: RouteStatus = "active"
    revision: Quantity = 0


class RouteResult(DomainModel):
    request_id: str
    vehicle_id: str
    route: Route | None = None
    reason: str | None = None
    graph_revision: Quantity = 0


class Assignment(DomainModel):
    order_id: str
    vehicle_id: str
    route_id: str


class Plan(DomainModel):
    plan_id: str
    revision: Quantity
    graph_revision: Quantity
    assignments: list[Assignment] = Field(default_factory=list)
    unassigned_order_ids: list[str] = Field(default_factory=list)
    objective_num: int = 0
    objective_den: int = 1

    @property
    def objective(self) -> float:
        return self.objective_num / self.objective_den if self.objective_den else 0.0


class Decision(DomainModel):
    decision_id: str
    seq: Quantity = 0
    run_id: str
    sim_time_ms: Quantity
    agent: str
    action: str
    inputs_summary: str
    rationale: str
    alternatives_considered: list[str] = Field(default_factory=list)
    outcome: str
    source: DecisionSource
    provider: Provider | None = None
    model_id: str | None = None
    causation_id: str | None = None


class Run(DomainModel):
    run_id: str
    scenario_id: str
    mode: RunMode
    seed: int
    graph_id: str
    sim_time_ms: Quantity
    speed: SimSpeed = 1
    status: RunStatus = "paused"
    last_seq: Quantity = 0


class CommandReceipt(DomainModel):
    run_id: str
    accepted_seq: Quantity
    event_id: str


class MetricsItem(DomainModel):
    item: Sku
    unit: str
    demand_quantity: Quantity
    delivered_quantity: Quantity
    unmet_quantity: Quantity
    fulfilment_pct: float | None
    weighted_fulfilment_pct: float | None


class MetricsCurrent(DomainModel):
    items: list[MetricsItem]
    fulfilment_pct: float | None
    weighted_fulfilment_pct: float | None
    avg_eta_ms: float | None
    max_eta_ms: int | None
    held_order_count: Quantity
    replan_count: Quantity
    hazard_reroute_count: Quantity
    last_replan_sim_ms: int | None
    max_replan_sim_ms: int | None
    last_replan_wall_ms: int | None
    max_replan_wall_ms: int | None
    orders_placed: Quantity
    orders_approved: Quantity
    llm_attempts: Quantity
    llm_valid_responses: Quantity
    fallback_decisions: Quantity


class ComparisonSide(DomainModel):
    projected_fulfilment_pct: float | None
    projected_weighted_fulfilment_pct: float | None
    avg_eta_ms: float | None
    max_eta_ms: int | None
    objective: float | None
    infeasible_order_count: Quantity


class MetricsComparison(DomainModel):
    capture_sim_time_ms: Quantity
    deadline_sim_time_ms: Quantity
    before: ComparisonSide
    after: ComparisonSide
    fulfilment_delta_pp: float | None


class MetricsPayload(DomainModel):
    run_id: str
    sim_time_ms: Quantity
    current: MetricsCurrent | None = None
    comparison: MetricsComparison | None = None


class ScenarioOption(DomainModel):
    scenario_id: str
    label: str
    description: str


class ProviderReadiness(DomainModel):
    groq: bool = False
    command_code: bool
    gemini: bool


class ErrorEnvelope(DomainModel):
    code: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)


class ErrorResponse(DomainModel):
    error: ErrorEnvelope
