from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def _client(tmp_path: Path, **overrides: object) -> TestClient:
    settings = Settings(
        database_path=tmp_path / "ready.sqlite",
        groq_api_key=None,
        command_code_api_key=None,
        google_api_key=None,
        bound_graph=False,
        **overrides,
    )
    return TestClient(create_app(settings))


def test_readyz_reports_database_and_modes(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        response = client.get("/readyz")
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "ready"
        assert body["database"] == "ok"
        assert body["modes"] == ["offline_sim", "replay"]


def test_security_headers_are_present(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        response = client.get("/healthz")
        assert response.headers["X-Content-Type-Options"] == "nosniff"
        assert response.headers["X-Frame-Options"] == "DENY"
        assert response.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
        assert "frame-ancestors 'none'" in response.headers["Content-Security-Policy"]
        assert "geolocation=()" in response.headers["Permissions-Policy"]


def test_production_hides_interactive_docs(tmp_path: Path) -> None:
    with _client(tmp_path, app_env="production") as client:
        assert client.get("/docs").status_code == 404
        assert client.get("/openapi.json").status_code == 404
        assert client.get("/readyz").status_code == 200


def test_cors_origins_come_from_configuration(tmp_path: Path) -> None:
    with _client(tmp_path, cors_origins="https://demo.example") as client:
        allowed = client.options(
            "/state",
            headers={
                "Origin": "https://demo.example",
                "Access-Control-Request-Method": "GET",
            },
        )
        denied = client.options(
            "/state",
            headers={
                "Origin": "https://evil.example",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert allowed.headers.get("access-control-allow-origin") == "https://demo.example"
        assert denied.headers.get("access-control-allow-origin") is None
