"""Record a deterministic S2 transcript as versioned JSONL."""

from __future__ import annotations

import argparse
import json
import tempfile
from pathlib import Path

from app.config import PROJECT_ROOT, Settings
from app.db.store import Store
from app.models.commands import FloodRoadCommand, RunCommand, ScenarioStartCommand
from app.runtime.engine import Engine
from app.sim.replay import canonical_hash


def record_s2(output: Path) -> dict[str, object]:
    with tempfile.TemporaryDirectory() as directory:
        settings = Settings(
            database_path=Path(directory) / "record.sqlite",
            command_code_api_key=None,
            google_api_key=None,
            bound_graph=True,
        )
        store = Store(settings.database_path)
        engine = Engine(settings, store)
        run_id = engine.start(
            "S2", ScenarioStartCommand(mode="offline_sim", seed=73)
        ).receipt.run_id
        engine.play(RunCommand(run_id=run_id))
        state = engine.get_state(run_id)
        assert state is not None
        initial_state = state.model_dump(mode="json")
        snapshots: dict[int, dict[str, object]] = {
            state.sim_time_ms: state.model_dump(mode="json")
        }
        while state.status == "running" and state.sim_time_ms < 25_000:
            engine.advance(run_id)
            state = engine.get_state(run_id)
            assert state is not None
            snapshots[state.sim_time_ms] = state.model_dump(mode="json")
        manifest = json.loads((PROJECT_ROOT / "data/graph/manifest.json").read_text())
        closure = tuple(manifest["s2"]["closure_edges"][0])
        engine.flood(FloodRoadCommand(run_id=run_id, edge=closure))
        engine.play(RunCommand(run_id=run_id))
        state = engine.get_state(run_id)
        assert state is not None
        snapshots[state.sim_time_ms] = state.model_dump(mode="json")
        while state.status == "running" and state.sim_time_ms < 260_000:
            engine.advance(run_id)
            state = engine.get_state(run_id)
            assert state is not None
            snapshots[state.sim_time_ms] = state.model_dump(mode="json")
        events = [
            envelope.model_dump(mode="json") for envelope in store.list_events(run_id, 0, 100_000)
        ]
        header = {
            "kind": "header",
            "schema_version": 1,
            "scenario_id": "S2",
            "graph_id": state.run.graph_id,
            "graph_sha256": manifest["graph_sha256"],
            "seed": state.run.seed,
            "initial_state": initial_state,
        }
        footer = {
            "kind": "end",
            "event_count": len(events),
            "events_sha256": canonical_hash(events),
            "snapshot_count": len(snapshots),
            "final_state_sha256": canonical_hash(state.model_dump(mode="json")),
        }
        output.parent.mkdir(parents=True, exist_ok=True)
        with output.open("w") as stream:
            stream.write(json.dumps(header, sort_keys=True) + "\n")
            for event in events:
                stream.write(json.dumps({"kind": "event", "event": event}, sort_keys=True) + "\n")
            for sim_time_ms in sorted(snapshots):
                stream.write(
                    json.dumps(
                        {
                            "kind": "snapshot",
                            "sim_time_ms": sim_time_ms,
                            "state": snapshots[sim_time_ms],
                        },
                        sort_keys=True,
                    )
                    + "\n"
                )
            stream.write(json.dumps(footer, sort_keys=True) + "\n")
        return {
            "events": len(events),
            "snapshots": len(snapshots),
            "final_sim_ms": state.sim_time_ms,
        }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scenario", default="S2", choices=["S2"])
    parser.add_argument("--output", type=Path, default=PROJECT_ROOT / "data/replay/S2.jsonl")
    args = parser.parse_args()
    result = record_s2(args.output)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
