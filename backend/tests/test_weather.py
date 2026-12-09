from pathlib import Path

from app.config import Settings
from app.db.store import Store
from app.models.commands import ScenarioStartCommand
from app.runtime.engine import Engine


def _engine(tmp_path: Path) -> Engine:
    settings = Settings(
        database_path=tmp_path / "weather.sqlite",
        groq_api_key=None,
        command_code_api_key=None,
        google_api_key=None,
        bound_graph=False,
    )
    return Engine(settings, Store(settings.database_path))


def test_wet_sample_raises_bridge_risk_and_records_decision(tmp_path: Path) -> None:
    engine = _engine(tmp_path)
    engine._weather_file.samples[0].precipitation_mm = 12.0

    run_id = engine.start("S1", ScenarioStartCommand(mode="offline_sim", seed=73)).receipt.run_id
    state = engine.get_state(run_id)
    assert state is not None
    assert state.weather is not None
    assert state.weather.precipitation_mm == 12.0

    graph = engine._graph(state)
    assert graph.edges[(2, 3, 0)].risk_bps == engine.settings.weather_risk_bps
    assert graph.edges[(2, 3, 1)].risk_bps == engine.settings.weather_risk_bps

    assert any(
        decision.action == "apply_weather_risk" for decision in state.decisions
    )
    route = next(iter(state.routes.values()))
    assert route.eta_ms == 20_000
    assert route.risk_ms > 0


def test_dry_sample_keeps_zero_risk(tmp_path: Path) -> None:
    engine = _engine(tmp_path)

    run_id = engine.start("S1", ScenarioStartCommand(mode="offline_sim", seed=73)).receipt.run_id
    state = engine.get_state(run_id)
    assert state is not None
    graph = engine._graph(state)
    assert all(edge.risk_bps == 0 for edge in graph.edges.values())
    assert not any(
        decision.action == "apply_weather_risk" for decision in state.decisions
    )


def test_observation_selects_sample_by_simulated_time(tmp_path: Path) -> None:
    engine = _engine(tmp_path)
    second = engine._weather_file.samples[1]
    second.precipitation_mm = 9.0

    first_observation = engine._observation(0)
    later_observation = engine._observation(engine.settings.weather_sample_interval_ms)

    assert first_observation.sample_id == str(engine._weather_file.samples[0].sample_id)
    assert later_observation.sample_id == str(second.sample_id)
    assert later_observation.precipitation_mm == 9.0
