import json

import pytest

from app.config import PROJECT_ROOT, Settings
from app.db.store import Store
from app.models.commands import (
    FloodRoadCommand,
    RunCommand,
    ScenarioStartCommand,
    SpeedCommand,
)
from app.runtime.engine import Engine
from app.runtime.errors import ApiError


def test_bound_s2_uses_real_bridge_and_manifest_detour(tmp_path) -> None:
    settings = Settings(
        database_path=tmp_path / "bound.sqlite",
        groq_api_key=None,
        command_code_api_key=None,
        google_api_key=None,
        bound_graph=True,
    )
    engine = Engine(settings, Store(settings.database_path))
    run_id = engine.start(
        "S2", ScenarioStartCommand(mode="offline_sim", seed=73)
    ).receipt.run_id
    engine.play(RunCommand(run_id=run_id))
    state = engine.get_state(run_id)
    assert state is not None
    while state.status == "running" and state.sim_time_ms < 25_000:
        engine.advance(run_id)
        state = engine.get_state(run_id)
        assert state is not None
    manifest = json.loads((PROJECT_ROOT / "data/graph/manifest.json").read_text())
    closures = {tuple(edge) for edge in manifest["s2"]["closure_edges"]}
    detour = tuple(tuple(edge) for edge in manifest["s2"]["detour"]["edges"])
    assert state.run.graph_id == "hyderabad-musi-v1"
    assert state.status == "paused"
    assert state.sim_time_ms == 20_906
    assert state.vehicles["V01"].node_id == manifest["s2"]["approach_node_id"]
    engine.flood(FloodRoadCommand(run_id=run_id, edge=tuple(sorted(closures)[0])))
    state = engine.get_state(run_id)
    assert state is not None
    assert set(state.closed_edges) == closures
    route = state.routes[state.vehicles["V01"].route_id or ""]
    assert tuple(route.edges) == detour
    assert state.comparison is not None
    assert state.comparison.after.avg_eta_ms == 209_936
    assert state.comparison.after.projected_fulfilment_pct == 100.0


def test_replay_is_validated_read_only_and_allows_playback_speed(tmp_path) -> None:
    settings = Settings(
        database_path=tmp_path / "replay.sqlite",
        groq_api_key=None,
        command_code_api_key=None,
        google_api_key=None,
        bound_graph=True,
    )
    engine = Engine(settings, Store(settings.database_path))
    assert "replay" in engine.available_modes()
    run_id = engine.start(
        "S2", ScenarioStartCommand(mode="replay", seed=73)
    ).receipt.run_id
    state = engine.get_state(run_id)
    assert state is not None
    assert state.run.sim_time_ms == 0
    initial_decisions = len(state.decisions)
    engine.speed(SpeedCommand(run_id=run_id, speed=5))
    with pytest.raises(ApiError, match="read-only"):
        engine.flood(FloodRoadCommand(run_id=run_id, edge=(2, 3, 0)))
    engine.play(RunCommand(run_id=run_id))
    engine.advance(run_id)
    state = engine.get_state(run_id)
    assert state is not None
    assert state.run.sim_time_ms == 1_000
    assert len(state.decisions) >= initial_decisions
    events = engine.store.list_events(run_id, 0, 100)
    assert any(event.sim_time_ms == 1_000 for event in events)
