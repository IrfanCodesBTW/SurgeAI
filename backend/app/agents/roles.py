"""Five role owners with shared deterministic narration boundaries."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.llm.adapter import Narrative, Narrator
from app.models.enums import RunMode


@dataclass
class RoleAgent:
    name: str
    narrator: Narrator

    def narrate(
        self,
        *,
        mode: RunMode,
        action: str,
        facts: dict[str, Any],
        fallback_summary: str,
    ) -> Narrative:
        return self.narrator.explain(
            role=self.name,  # type: ignore[arg-type]
            action=action,
            facts=facts,
            fallback_summary=fallback_summary,
            mode=mode,
        )


class HazardAgent(RoleAgent):
    def __init__(self, narrator: Narrator) -> None:
        super().__init__("Hazard", narrator)


class FleetAgent(RoleAgent):
    def __init__(self, narrator: Narrator) -> None:
        super().__init__("Fleet", narrator)


class SupplierAgent(RoleAgent):
    def __init__(self, narrator: Narrator) -> None:
        super().__init__("Supplier", narrator)


class RouteAgent(RoleAgent):
    def __init__(self, narrator: Narrator) -> None:
        super().__init__("Route", narrator)


class DispatcherAgent(RoleAgent):
    def __init__(self, narrator: Narrator) -> None:
        super().__init__("Dispatcher", narrator)


@dataclass
class AgentSet:
    hazard: HazardAgent
    fleet: FleetAgent
    supplier: SupplierAgent
    route: RouteAgent
    dispatcher: DispatcherAgent


def build_agents(narrator: Narrator) -> AgentSet:
    return AgentSet(
        hazard=HazardAgent(narrator),
        fleet=FleetAgent(narrator),
        supplier=SupplierAgent(narrator),
        route=RouteAgent(narrator),
        dispatcher=DispatcherAgent(narrator),
    )
