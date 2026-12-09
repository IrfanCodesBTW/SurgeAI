
from app.config import PROJECT_ROOT
from app.sim.replay import validate_recording


def test_committed_s2_recording_validates() -> None:
    recording = validate_recording(PROJECT_ROOT / "data/replay/S2.jsonl")
    assert recording["header"]["scenario_id"] == "S2"
    assert recording["header"]["graph_id"] == "hyderabad-musi-v1"
    assert recording["footer"]["event_count"] == len(recording["events"])
    assert len(recording["events"]) > 0
    assert recording["header"]["initial_state"]["run"]["sim_time_ms"] == 0
    assert recording["footer"]["snapshot_count"] == len(recording["snapshots"])
    assert min(recording["snapshots"]) == 0
    assert max(recording["snapshots"]) >= 200_000
