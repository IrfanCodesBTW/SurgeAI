from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def _client(tmp_path: Path, **overrides: object) -> TestClient:
    settings = Settings(
        database_path=tmp_path / "limits.sqlite",
        groq_api_key=None,
        command_code_api_key=None,
        google_api_key=None,
        bound_graph=False,
        **overrides,
    )
    return TestClient(create_app(settings))


def test_post_rate_limit_returns_429(tmp_path: Path) -> None:
    with _client(tmp_path, rate_limit_per_minute=2) as client:
        for index in range(2):
            response = client.post(
                "/scenarios/S1/start",
                json={"mode": "offline_sim"},
                headers={"Idempotency-Key": f"key-{index}"},
            )
            assert response.status_code == 200
        limited = client.post(
            "/scenarios/S1/start",
            json={"mode": "offline_sim"},
            headers={"Idempotency-Key": "key-limited"},
        )
        assert limited.status_code == 429
        assert limited.json()["error"]["code"] == "RATE_LIMITED"
        assert int(limited.headers["Retry-After"]) >= 1


def test_oversized_body_is_rejected(tmp_path: Path) -> None:
    with _client(tmp_path, max_request_bytes=1024) as client:
        payload = '{"mode":"offline_sim","pad":"' + ("x" * 2000) + '"}'
        response = client.post(
            "/scenarios/S1/start",
            content=payload,
            headers={
                "Content-Type": "application/json",
                "Idempotency-Key": "oversized",
            },
        )
        assert response.status_code == 413
        assert response.json()["error"]["code"] == "REQUEST_TOO_LARGE"


def test_overlong_idempotency_key_is_rejected(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        response = client.post(
            "/scenarios/S1/start",
            json={"mode": "offline_sim"},
            headers={"Idempotency-Key": "k" * 129},
        )
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "INVALID_IDEMPOTENCY_KEY"


def test_invalid_idempotency_characters_are_rejected(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        response = client.post(
            "/scenarios/S1/start",
            json={"mode": "offline_sim"},
            headers={"Idempotency-Key": "bad key with spaces"},
        )
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "INVALID_IDEMPOTENCY_KEY"


def test_overlong_run_id_fails_validation(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        response = client.post(
            "/sim/play",
            json={"run_id": "x" * 65},
            headers={"Idempotency-Key": "run-id-check"},
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"
