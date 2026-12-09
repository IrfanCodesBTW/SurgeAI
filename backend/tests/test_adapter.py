import asyncio
from pathlib import Path

import httpx
import pytest
from pydantic import SecretStr

from app.config import Settings
from app.llm.adapter import Narrator, _clean_json_text


def _settings(tmp_path: Path) -> Settings:
    return Settings(
        database_path=tmp_path / "adapter.sqlite",
        groq_api_key=SecretStr("groq-key"),
        command_code_api_key=SecretStr("cc-key"),
        google_api_key=None,
        bound_graph=False,
    )


class _FakeResponse:
    def raise_for_status(self) -> None:
        return None

    def json(self) -> dict[str, object]:
        return {
            "model": "reported-model",
            "choices": [{"message": {"content": '{"summary":"Weather context loaded."}'}}],
        }


def test_clean_json_text_strips_code_fences() -> None:
    assert _clean_json_text('```json\n{"summary":"x"}\n```') == '{"summary":"x"}'


def test_openai_compatible_client_parses_response(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    captured: dict[str, object] = {}

    async def fake_post(
        self: httpx.AsyncClient, url: str, headers: dict[str, str], json: dict[str, object]
    ) -> _FakeResponse:
        captured["url"] = url
        captured["authorization"] = headers["Authorization"]
        captured["model"] = json["model"]
        return _FakeResponse()

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    narrator = Narrator(_settings(tmp_path))

    summary, provider, model_id = asyncio.run(
        narrator._invoke_openai_compatible(
            {"role": "Hazard", "action": "load_weather", "facts": {}},
            base_url="https://api.groq.com/openai/v1",
            key="secret-key",
            model_id="qwen/test",
            provider="groq",
        )
    )

    assert summary == '{"summary":"Weather context loaded."}'
    assert provider == "groq"
    assert model_id == "reported-model"
    assert captured["url"] == "https://api.groq.com/openai/v1/chat/completions"
    assert captured["authorization"] == "Bearer secret-key"
    assert captured["model"] == "qwen/test"


def test_openai_compatible_client_propagates_transport_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def failing_post(
        self: httpx.AsyncClient, url: str, headers: dict[str, str], json: dict[str, object]
    ) -> _FakeResponse:
        raise httpx.ConnectError("no route")

    monkeypatch.setattr(httpx.AsyncClient, "post", failing_post)
    narrator = Narrator(_settings(tmp_path))

    with pytest.raises(httpx.ConnectError):
        asyncio.run(
            narrator._invoke_openai_compatible(
                {},
                base_url="https://api.groq.com/openai/v1",
                key="secret-key",
                model_id="qwen/test",
                provider="groq",
            )
        )


def test_offline_explanation_makes_no_provider_call(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    narrator = Narrator(_settings(tmp_path))

    async def forbidden(*args: object, **kwargs: object) -> tuple[str, str, str]:
        raise AssertionError("offline mode must not call a provider")

    monkeypatch.setattr(narrator, "_invoke", forbidden)
    result = narrator.explain(
        role="Hazard",
        action="load_weather",
        facts={},
        fallback_summary="rule sentence",
        mode="offline_sim",
    )

    assert result.source == "rule"
    assert result.fallback is False
    assert result.summary == "rule sentence"


def test_invalid_json_falls_back_after_two_attempts(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    narrator = Narrator(_settings(tmp_path))

    async def invalid(*args: object, **kwargs: object) -> tuple[str, str, str]:
        return ("not-json", "groq", "qwen/test")

    monkeypatch.setattr(narrator, "_invoke", invalid)
    result = narrator.explain(
        role="Hazard",
        action="load_weather",
        facts={},
        fallback_summary="rule sentence",
        mode="live_groq",
    )

    assert result.source == "fallback"
    assert result.attempts == 2
    assert result.fallback is True
