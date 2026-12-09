"""Shared enums for the ReliefSwarm domain and wire contracts."""

from typing import Literal, TypeAlias

Sku: TypeAlias = Literal["drinking_water", "food_kits", "medical_kits", "blankets"]
SKUS: tuple[Sku, ...] = ("drinking_water", "food_kits", "medical_kits", "blankets")
UNITS: dict[str, str] = {
    "drinking_water": "L",
    "food_kits": "kits",
    "medical_kits": "kits",
    "blankets": "blankets",
}
Priority: TypeAlias = Literal[1, 2, 3]
PriorityWeight: dict[int, int] = {1: 3, 2: 2, 3: 1}

RunMode: TypeAlias = Literal[
    "live_groq", "live_deepseek", "live_gemini", "offline_sim", "replay"
]
RunStatus: TypeAlias = Literal["paused", "running", "completed"]
SimSpeed: TypeAlias = Literal[1, 5, 20]
VehicleStatus: TypeAlias = Literal["available", "reserved", "en_route", "held", "broken"]
OrderStatus: TypeAlias = Literal[
    "pending_approval", "placed", "dispatched", "delivered", "rejected", "held", "cancelled"
]
ReservationStatus: TypeAlias = Literal["reserved", "consumed", "released"]
RouteStatus: TypeAlias = Literal["active", "invalidated", "completed"]
Severity: TypeAlias = Literal["caution", "danger", "blocked"]
EdgeStatus: TypeAlias = Literal["open", "caution", "blocked"]
HazardSource: TypeAlias = Literal["weather_inference", "scenario", "operator"]
WeatherSource: TypeAlias = Literal["live", "cached", "fixture"]
DecisionSource: TypeAlias = Literal["llm", "fallback", "rule"]
Provider: TypeAlias = Literal["groq", "command_code", "gemini"]
Stop: TypeAlias = Literal["pickup", "dropoff"]
IncidentSource: TypeAlias = Literal["scenario", "operator"]
PlanTrigger: TypeAlias = Literal[
    "initial", "hazard", "breakdown", "stockout", "demand", "approval", "road_cleared", "repair"
]
