"""Strict request bodies for the dashboard API."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.domain import EdgeRef
from app.models.enums import RunMode, SimSpeed, Sku


class CommandModel(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("edge", "edges", check_fields=False)
    @classmethod
    def validate_edge_keys(cls, value: EdgeRef | list[EdgeRef] | None):
        if value is None:
            return value
        edges = value if isinstance(value, list) else [value]
        for edge in edges:
            if len(edge) != 3 or edge[2] < 0:
                raise ValueError("edge key must be a nonnegative integer")
        return value


class ScenarioStartCommand(CommandModel):
    mode: RunMode
    seed: int | None = Field(default=None, ge=0)


class RunCommand(CommandModel):
    run_id: str = Field(min_length=1)


class SpeedCommand(CommandModel):
    run_id: str = Field(min_length=1)
    speed: SimSpeed


class FloodRoadCommand(CommandModel):
    run_id: str = Field(min_length=1)
    edge: EdgeRef
    edges: list[EdgeRef] | None = None


class StockoutCommand(CommandModel):
    run_id: str = Field(min_length=1)
    supplier_id: str = Field(min_length=1)
    sku: Sku
    available_quantity: Annotated[int, Field(strict=True, ge=0)] = 0


class BreakdownCommand(CommandModel):
    run_id: str = Field(min_length=1)
    vehicle_id: str = Field(min_length=1)


class RepairCommand(CommandModel):
    run_id: str = Field(min_length=1)
    vehicle_id: str = Field(min_length=1)


class DemandCommand(CommandModel):
    run_id: str = Field(min_length=1)
    camp_id: str = Field(min_length=1)
    sku: Sku
    quantity: Annotated[int, Field(strict=True, gt=0)]


class RoadCommand(CommandModel):
    run_id: str = Field(min_length=1)
    edge: EdgeRef


class DecisionCommand(CommandModel):
    run_id: str = Field(min_length=1)
