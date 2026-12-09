from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def _client(tmp_path: Path) -> TestClient:
    return TestClient(
        create_app(
            Settings(
                database_path=tmp_path / "api.sqlite",
                groq_api_key=None,
                command_code_api_key=None,
                google_api_key=None,
                bound_graph=False,
            )
        )
    )


def test_empty_state_matches_contract_shape(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        state = client.get("/state").json()
        assert state["run_id"] is None
        assert state["last_seq"] == 0
        assert state["available_modes"] == ["offline_sim", "replay"]
        assert state["vehicles"] == []
        assert state["approval_threshold_paise"] == 5_000_000


def test_unknown_scenario_and_bad_cursor_are_structured_errors(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        unknown = client.post(
            "/scenarios/NOPE/start",
            json={"mode": "offline_sim"},
            headers={"Idempotency-Key": "nope"},
        )
        assert unknown.status_code == 404
        assert unknown.json()["error"]["code"] == "UNKNOWN_SCENARIO"
        bad = client.get(
            "/stream",
            params={"run_id": "missing", "after_seq": 0},
            headers={"Last-Event-ID": "not-an-int"},
        )
        assert bad.status_code == 400
        assert bad.json()["error"]["code"] == "INVALID_CURSOR"


def test_start_state_metrics_and_decisions(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        response = client.post(
            "/scenarios/S1/start",
            json={"mode": "offline_sim", "seed": 73},
            headers={"Idempotency-Key": "start-1"},
        )
        assert response.status_code == 200
        receipt = response.json()
        run_id = receipt["run_id"]
        state = client.get("/state").json()
        assert state["run_id"] == run_id
        assert state["scenario_id"] == "S1"
        assert state["status"] == "paused"
        assert state["approval_threshold_paise"] == 5_000_000
        assert state["provider_readiness"] == {
            "groq": False,
            "command_code": False,
            "gemini": False,
        }
        assert client.get("/metrics", params={"run_id": run_id}).status_code == 200
        decisions = client.get("/decisions", params={"run_id": run_id}).json()
        assert decisions["run_id"] == run_id
        assert len(decisions["items"]) >= 5


def test_idempotent_retry_and_conflict(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        headers = {"Idempotency-Key": "same-key"}
        first = client.post(
            "/scenarios/S1/start", json={"mode": "offline_sim"}, headers=headers
        )
        second = client.post(
            "/scenarios/S1/start", json={"mode": "offline_sim"}, headers=headers
        )
        assert first.status_code == second.status_code == 200
        assert first.json() == second.json()
        conflict = client.post(
            "/scenarios/S2/start", json={"mode": "offline_sim"}, headers=headers
        )
        assert conflict.status_code == 409
        assert conflict.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"


def test_invalid_edge_key_is_rejected(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        response = client.post(
            "/scenarios/S2/start",
            json={"mode": "offline_sim"},
            headers={"Idempotency-Key": "edge-start"},
        )
        run_id = response.json()["run_id"]
        invalid = client.post(
            "/events/flood-road",
            json={"run_id": run_id, "edge": [2, 3, -1]},
            headers={"Idempotency-Key": "bad-edge"},
        )
        assert invalid.status_code == 422
        assert invalid.json()["error"]["code"] == "VALIDATION_ERROR"


def test_missing_idempotency_key_returns_contract_error(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        response = client.post("/scenarios/S1/start", json={"mode": "offline_sim"})
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "MISSING_IDEMPOTENCY_KEY"


def test_live_mode_without_credentials_is_unavailable(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        response = client.post(
            "/scenarios/S1/start",
            json={"mode": "live_deepseek"},
            headers={"Idempotency-Key": "live-blocked"},
        )
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "MODE_UNAVAILABLE"


def test_replay_allows_speed_and_rejects_mutation(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        replay = client.post(
            "/scenarios/S2/start",
            json={"mode": "replay"},
            headers={"Idempotency-Key": "replay-start"},
        )
        assert replay.status_code == 200
        run_id = replay.json()["run_id"]
        speed = client.post(
            "/sim/speed",
            json={"run_id": run_id, "speed": 5},
            headers={"Idempotency-Key": "replay-speed"},
        )
        assert speed.status_code == 200
        flood = client.post(
            "/events/flood-road",
            json={"run_id": run_id, "edge": [2, 3, 0]},
            headers={"Idempotency-Key": "replay-flood"},
        )
        assert flood.status_code == 409
        assert flood.json()["error"]["code"] == "REPLAY_READ_ONLY"


def test_duplicate_flood_returns_conflict_and_stream_emits(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        receipt = client.post(
            "/scenarios/S2/start",
            json={"mode": "offline_sim"},
            headers={"Idempotency-Key": "s2-start"},
        ).json()
        run_id = receipt["run_id"]
        client.post("/sim/play", json={"run_id": run_id}, headers={"Idempotency-Key": "play"})
        for _ in range(10):
            client.app.state.engine.advance(run_id)
        flood = client.post(
            "/events/flood-road",
            json={"run_id": run_id, "edge": [2, 3, 0]},
            headers={"Idempotency-Key": "flood"},
        )
        assert flood.status_code == 202
        duplicate = client.post(
            "/events/flood-road",
            json={"run_id": run_id, "edge": [2, 3, 0]},
            headers={"Idempotency-Key": "flood-2"},
        )
        assert duplicate.status_code == 409
        assert duplicate.json()["error"]["code"] == "ROAD_ALREADY_BLOCKED"
        with client.stream(
            "GET", "/stream", params={"run_id": run_id, "after_seq": 0}
        ) as stream:
            assert stream.status_code == 200
            lines = stream.iter_lines()
            line = next(lines)
            while not line.startswith("data:"):
                line = next(lines)
            assert '"run_id"' in line
