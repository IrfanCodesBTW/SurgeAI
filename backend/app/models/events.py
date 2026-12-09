"""Versioned event envelopes and the event registry."""

from __future__ import annotations

from typing import Any, Literal, TypeAlias
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

EventType: TypeAlias = Literal[
    "ScenarioStarted",
    "SimControlChanged",
    "SimulationTick",
    "WeatherObserved",
    "FloodRoadRequested",
    "RoadReopenRequested",
    "HazardUpdated",
    "RoadBlocked",
    "RoadCleared",
    "VehicleBreakdownRequested",
    "VehicleRepairRequested",
    "VehicleMoved",
    "VehicleBreakdown",
    "VehicleAvailable",
    "SupplierStockoutRequested",
    "StockUpdated",
    "StockOut",
    "DemandUpdated",
    "OrderQuoteRequested",
    "OrderQuoted",
    "RouteRequested",
    "RoutePlanned",
    "RouteInvalidated",
    "PlanCreated",
    "PlanRevised",
    "OrderPlaced",
    "OrderDispatched",
    "ApprovalRequested",
    "OrderApproved",
    "OrderRejected",
    "OrderCancelled",
    "CargoTransferred",
    "ArrivalReached",
    "DeliveryHeld",
    "DeliveryCompleted",
    "DecisionRecorded",
]

EVENT_FIELDS: dict[str, frozenset[str]] = {
    "ScenarioStarted": frozenset({"scenario_id", "mode", "seed", "graph_id"}),
    "SimControlChanged": frozenset({"operation", "status", "speed", "reason"}),
    "SimulationTick": frozenset({"delta_sim_ms"}),
    "WeatherObserved": frozenset({"sample_id"}),
    "FloodRoadRequested": frozenset({"edge", "source"}),
    "RoadReopenRequested": frozenset({"edge"}),
    "HazardUpdated": frozenset({"hazard_id", "severity", "source", "graph_revision"}),
    "RoadBlocked": frozenset({"edge", "graph_revision", "hazard_id"}),
    "RoadCleared": frozenset({"edge", "graph_revision", "hazard_id"}),
    "VehicleBreakdownRequested": frozenset({"vehicle_id", "source"}),
    "VehicleRepairRequested": frozenset({"vehicle_id"}),
    "VehicleMoved": frozenset({"vehicle_id", "node_id", "edge", "offset_mm", "route_id"}),
    "VehicleBreakdown": frozenset({"vehicle_id", "route_id"}),
    "VehicleAvailable": frozenset({"vehicle_id"}),
    "SupplierStockoutRequested": frozenset(
        {"supplier_id", "sku", "available_quantity", "source"}
    ),
    "StockUpdated": frozenset({"supplier_id", "stock", "reserved", "revision"}),
    "StockOut": frozenset({"supplier_id", "sku", "remaining_quantity", "affected_order_ids"}),
    "DemandUpdated": frozenset({"camp_id", "demand", "priority", "source"}),
    "OrderQuoteRequested": frozenset({"request_id", "camp_id", "items"}),
    "OrderQuoted": frozenset(
        {"quote_id", "request_id", "supplier_id", "camp_id", "items", "total_paise"}
    ),
    "RouteRequested": frozenset({"request_id", "vehicle_id", "target_node"}),
    "RoutePlanned": frozenset(
        {"request_id", "vehicle_id", "route_id", "reason", "graph_revision"}
    ),
    "RouteInvalidated": frozenset({"route_id", "vehicle_id", "blocked_edge", "graph_revision"}),
    "PlanCreated": frozenset({"plan_id", "revision", "graph_revision"}),
    "PlanRevised": frozenset(
        {"plan_id", "revision", "graph_revision", "replaced_plan_id", "trigger"}
    ),
    "OrderPlaced": frozenset({"order_id", "reservation_id", "total_paise"}),
    "OrderDispatched": frozenset({"order_id", "vehicle_id", "items"}),
    "ApprovalRequested": frozenset({"order_id", "total_paise", "threshold_paise"}),
    "OrderApproved": frozenset({"order_id", "revision"}),
    "OrderRejected": frozenset({"order_id", "revision"}),
    "OrderCancelled": frozenset({"order_id", "reason", "revision"}),
    "CargoTransferred": frozenset(
        {"order_id", "from_vehicle_id", "to_vehicle_id", "items", "node_id", "revision"}
    ),
    "ArrivalReached": frozenset({"order_id", "vehicle_id", "stop"}),
    "DeliveryHeld": frozenset({"order_id", "vehicle_id", "reason", "revision"}),
    "DeliveryCompleted": frozenset({"order_id", "vehicle_id", "camp_id", "items"}),
    "DecisionRecorded": frozenset(
        {"decision_id", "agent", "action", "source", "provider", "model_id"}
    ),
}


class EventEnvelope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    event_id: UUID
    seq: int = Field(ge=1)
    run_id: UUID
    sim_time_ms: int = Field(ge=0)
    type: EventType
    schema_version: Literal[1] = 1
    payload: dict[str, Any]
    causation_id: UUID | None = None

    @field_validator("payload")
    @classmethod
    def validate_payload_shape(cls, payload: dict[str, Any], info: Any) -> dict[str, Any]:
        event_type = info.data.get("type")
        if event_type not in EVENT_FIELDS:
            raise ValueError(f"unknown event type: {event_type}")
        expected = EVENT_FIELDS[event_type]
        actual = frozenset(payload)
        if actual != expected:
            missing = sorted(expected - actual)
            extra = sorted(actual - expected)
            raise ValueError(f"{event_type} payload mismatch; missing={missing} extra={extra}")
        return payload

    @field_validator("schema_version")
    @classmethod
    def require_schema_v1(cls, value: int) -> int:
        if value != 1:
            raise ValueError("unsupported event schema version")
        return value
