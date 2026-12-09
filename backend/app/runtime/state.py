"""Serializable authoritative state for one simulation run."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

from app.models.domain import (
    Camp,
    Decision,
    EdgeRef,
    Hazard,
    MetricsComparison,
    Order,
    Plan,
    Quote,
    Reservation,
    Route,
    Run,
    Supplier,
    Vehicle,
    WeatherObservation,
)
from app.models.enums import RunMode, RunStatus, SimSpeed


class WorldState(BaseModel):
    model_config = ConfigDict(extra="forbid")

    run: Run
    graph_revision: int = 0
    suppliers: dict[str, Supplier] = Field(default_factory=dict)
    camps: dict[str, Camp] = Field(default_factory=dict)
    vehicles: dict[str, Vehicle] = Field(default_factory=dict)
    routes: dict[str, Route] = Field(default_factory=dict)
    orders: dict[str, Order] = Field(default_factory=dict)
    reservations: dict[str, Reservation] = Field(default_factory=dict)
    quotes: dict[str, Quote] = Field(default_factory=dict)
    hazards: dict[str, Hazard] = Field(default_factory=dict)
    plans: dict[str, Plan] = Field(default_factory=dict)
    decisions: list[Decision] = Field(default_factory=list)
    weather: WeatherObservation | None = None
    closed_edges: list[EdgeRef] = Field(default_factory=list)
    depart_at: dict[str, int] = Field(default_factory=dict)
    movement_progress: dict[str, dict[str, int]] = Field(default_factory=dict)
    milestone_paused: list[int] = Field(default_factory=list)
    auto_pause_at_ms: int | None = None
    script_actions_done: list[str] = Field(default_factory=list)
    previous_route_by_order: dict[str, list[EdgeRef]] = Field(default_factory=dict)
    aliases: dict[str, str] = Field(default_factory=dict)
    comparison: MetricsComparison | None = None
    replan_count: int = 0
    hazard_reroute_count: int = 0
    orders_created: int = 0
    orders_approved: int = 0
    llm_attempts: int = 0
    llm_valid_responses: int = 0
    fallback_decisions: int = 0
    last_replan_sim_ms: int | None = None
    max_replan_sim_ms: int | None = None
    last_replan_wall_ms: int | None = None
    max_replan_wall_ms: int | None = None
    decision_seq: int = 0

    @property
    def run_id(self) -> str:
        return self.run.run_id

    @property
    def sim_time_ms(self) -> int:
        return self.run.sim_time_ms

    @property
    def speed(self) -> SimSpeed:
        return self.run.speed

    @property
    def mode(self) -> RunMode:
        return self.run.mode

    @property
    def status(self) -> RunStatus:
        return self.run.status
