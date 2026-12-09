from pathlib import Path

from app.config import Settings
from app.db.store import Store
from app.models.commands import RunCommand, ScenarioStartCommand
from app.runtime.engine import Engine


def test_replay_consumes_recorded_snapshots_to_completion(tmp_path: Path) -> None:
    settings = Settings(
        database_path=tmp_path / "playback.sqlite",
        groq_api_key=None,
        command_code_api_key=None,
        google_api_key=None,
        bound_graph=False,
    )
    engine = Engine(settings, Store(settings.database_path))
    run_id = engine.start(
        "S2", ScenarioStartCommand(mode="replay", seed=73)
    ).receipt.run_id
    engine.play(RunCommand(run_id=run_id))
    for _ in range(300):
        engine.advance(run_id)
        state = engine.get_state(run_id)
        assert state is not None
        if state.status == "completed":
            break
    state = engine.get_state(run_id)
    assert state is not None
    assert state.mode == "replay"
    assert state.status == "completed"
    assert state.sim_time_ms == 260_906
    assert state.hazards
    assert state.camps["C01"].delivered["drinking_water"] == 100
    assert any(len(route.edges) >= 68 for route in state.routes.values())
