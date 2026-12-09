"""Read-model response envelopes for the HTTP API."""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.models.domain import Decision, MetricsComparison, MetricsCurrent, ProviderReadiness
from app.models.enums import RunMode, RunStatus, SimSpeed


class ResponseModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class StateProjection(ResponseModel):
    schema_version: int = 1
    run_id: str | None = None
    last_seq: int = 0
    scenario_id: str | None = None
    mode: RunMode | None = None
    seed: int | None = None
    graph_id: str | None = None
    sim_time_ms: int = 0
    status: RunStatus | None = None
    speed: SimSpeed = 1
    vehicles: list[dict[str, Any]] = Field(default_factory=list)
    suppliers: list[dict[str, Any]] = Field(default_factory=list)
    camps: list[dict[str, Any]] = Field(default_factory=list)
    hazards: list[dict[str, Any]] = Field(default_factory=list)
    routes: list[dict[str, Any]] = Field(default_factory=list)
    orders: list[dict[str, Any]] = Field(default_factory=list)
    reservations: list[dict[str, Any]] = Field(default_factory=list)
    weather: dict[str, Any] | None = None
    provenance: dict[str, Any] = Field(default_factory=dict)
    provider_readiness: ProviderReadiness = Field(
        default_factory=lambda: ProviderReadiness(
            groq=False, command_code=False, gemini=False
        )
    )
    available_modes: list[str] = Field(
        default_factory=lambda: ["live_deepseek", "live_gemini", "offline_sim", "replay"]
    )
    approval_threshold_paise: int = 5_000_000


class DecisionsResponse(ResponseModel):
    run_id: str
    items: list[Decision] = Field(default_factory=list)
    next_after_seq: int | None = None


class MetricsResponse(ResponseModel):
    run_id: str
    sim_time_ms: int = 0
    current: MetricsCurrent | None = None
    comparison: MetricsComparison | None = None
