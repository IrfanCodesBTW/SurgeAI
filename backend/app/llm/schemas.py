"""Strict model-output schemas for the five advisory roles."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field


class Advice(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    summary: Annotated[str, Field(min_length=1, max_length=250)]
    advisory_level: Literal["safe", "caution", "danger"] | None = None
    anomaly: Literal["none", "stalled", "off_route", "breakdown"] | None = None
    accepted_route_id: str | None = None
    selected_plan_id: str | None = None
    alternative_ids: list[str] = Field(default_factory=list, max_length=3)
    recommended_quote_id: str | None = None
