from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def test_compiled_frontend_is_served_same_origin(tmp_path: Path) -> None:
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("<!doctype html><title>ReliefSwarm</title>")
    (dist / "assets").mkdir()
    (dist / "assets" / "app.js").write_text("console.log('reliefswarm');")

    settings = Settings(
        database_path=tmp_path / "static.sqlite",
        groq_api_key=None,
        command_code_api_key=None,
        google_api_key=None,
        bound_graph=False,
        frontend_dist=dist,
    )
    with TestClient(create_app(settings)) as client:
        index = client.get("/")
        assert index.status_code == 200
        assert "ReliefSwarm" in index.text

        asset = client.get("/assets/app.js")
        assert asset.status_code == 200
        assert "reliefswarm" in asset.text

        health = client.get("/healthz")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        api = client.get("/openapi.json")
        assert api.status_code == 200
