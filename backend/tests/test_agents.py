from pathlib import Path
from typing import Any

from pydantic import SecretStr

from app.agents.roles import build_agents
from app.config import Settings
from app.db.store import Store
from app.llm.adapter import Narrator
from app.models.commands import FloodRoadCommand, RunCommand, ScenarioStartCommand
from app.models.enums import Provider, RunMode
from app.runtime.engine import Engine
from app.runtime.metrics import current_metrics


class PassingNarrator(Narrator):
    async def _invoke(
        self, role: str, action: str, facts: dict[str, Any], mode: RunMode
    ) -> tuple[str, Provider, str]:
        return ('{"summary":"The deterministic route excludes the blocked edge."}', "command_code", "deepseek/deepseek-v4.1-flash")


class FailingNarrator(Narrator):
    async def _invoke(
        self, role: str, action: str, facts: dict[str, Any], mode: RunMode
    ) -> tuple[str, Provider, str]:
        raise TimeoutError("provider timed out")


def _live_settings(tmp_path: Path) -> Settings:
    return Settings(
        database_path=tmp_path / "agents.sqlite",
        groq_api_key=None,
        command_code_api_key=SecretStr("test-key"),
        google_api_key=None,
        bound_graph=False,
    )


def test_model_success_is_labeled_and_counted(tmp_path: Path) -> None:
    settings = _live_settings(tmp_path)
    store = Store(settings.database_path)
    engine = Engine(settings, store)
    narrator = PassingNarrator(settings)
    engine.narrator = narrator
    engine.agents = build_agents(narrator)
    run_id = engine.start(
        "S2", ScenarioStartCommand(mode="live_deepseek", seed=73)
    ).receipt.run_id
    engine.play(RunCommand(run_id=run_id))
    for _ in range(10):
        engine.advance(run_id)
    engine.flood(FloodRoadCommand(run_id=run_id, edge=(2, 3, 0)))
    state = engine.get_state(run_id)
    assert state is not None
    llm_decisions = [decision for decision in state.decisions if decision.source == "llm"]
    assert llm_decisions
    assert all(decision.provider == "command_code" for decision in llm_decisions)
    assert all(decision.model_id == "deepseek/deepseek-v4.1-flash" for decision in llm_decisions)
    metrics = current_metrics(state)
    assert metrics.llm_attempts == len(llm_decisions)
    assert metrics.llm_valid_responses == len(llm_decisions)
    assert metrics.fallback_decisions == 0


def test_failed_model_retries_then_falls_back(tmp_path: Path) -> None:
    narrator = FailingNarrator(_live_settings(tmp_path))
    result = narrator.explain(
        role="Route",
        action="commit_detour",
        facts={"blocked_edges": [[2, 3, 0]]},
        fallback_summary="Deterministic fallback keeps the checked route.",
        mode="live_gemini",
    )
    assert result.source == "fallback"
    assert result.provider is None
    assert result.model_id is None
    assert result.attempts == 2
    assert result.valid_responses == 0
    assert result.fallback is True


def test_narrator_rejects_invalid_json_before_fallback(tmp_path: Path) -> None:
    class InvalidJsonNarrator(Narrator):
        async def _invoke(
            self, role: str, action: str, facts: dict[str, Any], mode: RunMode
        ) -> tuple[str, Provider, str]:
            return ("not-json", "gemini", "gemini-flash-latest")

    narrator = InvalidJsonNarrator(_live_settings(tmp_path))
    result = narrator.explain(
        role="Dispatcher",
        action="revise_plan",
        facts={},
        fallback_summary="Fallback after invalid structured output.",
        mode="live_gemini",
    )
    assert result.source == "fallback"
    assert result.attempts == 2


def test_groq_is_listed_as_primary_live_mode_when_configured(tmp_path: Path) -> None:
    settings = Settings(
        database_path=tmp_path / "groq.sqlite",
        groq_api_key=SecretStr("test-key"),
        command_code_api_key=SecretStr("secondary-key"),
        google_api_key=None,
        bound_graph=False,
    )
    engine = Engine(settings, Store(settings.database_path))
    assert engine.available_modes()[:2] == ["live_groq", "live_deepseek"]


def test_each_role_owns_its_name(tmp_path: Path) -> None:
    agents = build_agents(Narrator(_live_settings(tmp_path)))
    assert agents.hazard.name == "Hazard"
    assert agents.fleet.name == "Fleet"
    assert agents.supplier.name == "Supplier"
    assert agents.route.name == "Route"
    assert agents.dispatcher.name == "Dispatcher"
