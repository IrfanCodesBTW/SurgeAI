"""Versioned Phase 1 seed and weather inputs."""

from datetime import datetime
from typing import Annotated, Generic, Literal, TypeVar
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

Sku = Literal["drinking_water", "food_kits", "medical_kits", "blankets"]
Quantity = Annotated[int, Field(strict=True, ge=0)]
Items = dict[Sku, Quantity]
Priority = Literal[1, 2, 3]


class FixtureModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SupplierSeed(FixtureModel):
    supplier_id: str
    name: str
    node_id: int
    stock: Items
    reserved: Items
    unit_price_paise: Items
    revision: Quantity = 0
    simulated: Literal[True]

    @model_validator(mode="after")
    def check_stock_and_prices(self) -> "SupplierSeed":
        if any(count > self.stock.get(sku, 0) for sku, count in self.reserved.items()):
            raise ValueError("reservation exceeds stock")
        if any(count and sku not in self.unit_price_paise for sku, count in self.stock.items()):
            raise ValueError("every stocked SKU requires a price")
        return self


class CampSeed(FixtureModel):
    camp_id: str
    name: str
    node_id: int
    population: Quantity
    priority: Priority
    demand: Items
    delivered: Items
    revision: Quantity = 0
    simulated: Literal[True]

    @model_validator(mode="after")
    def check_deliveries(self) -> "CampSeed":
        if any(count > self.demand.get(sku, 0) for sku, count in self.delivered.items()):
            raise ValueError("delivered quantity exceeds demand")
        return self


class VehicleSeed(FixtureModel):
    vehicle_id: str
    name: str
    depot_node_id: int
    speed_kph: Annotated[float, Field(gt=0)]
    capacity: Items
    cargo: Items
    status: Literal["available"]
    revision: Quantity = 0
    simulated: Literal[True]

    @model_validator(mode="after")
    def check_cargo(self) -> "VehicleSeed":
        if any(count > self.capacity.get(sku, 0) for sku, count in self.cargo.items()):
            raise ValueError("cargo exceeds capacity")
        return self


SeedItem = TypeVar("SeedItem", SupplierSeed, CampSeed, VehicleSeed)


class SeedFile(FixtureModel, Generic[SeedItem]):
    schema_version: Literal[1]
    graph_id: str
    items: list[SeedItem]


class WeatherSample(FixtureModel):
    sample_id: UUID
    observed_at: datetime
    valid_at: datetime
    position: tuple[Annotated[float, Field(ge=-180, le=180)], Annotated[float, Field(ge=-90, le=90)]]
    precipitation_mm: Annotated[float, Field(ge=0)]
    precipitation_probability_pct: Annotated[int, Field(ge=0, le=100)]
    wind_kph: Annotated[float, Field(ge=0)]
    source: Literal["live", "cached", "fixture"]


class WeatherFile(FixtureModel):
    schema_version: Literal[1]
    samples: Annotated[list[WeatherSample], Field(min_length=1)]
