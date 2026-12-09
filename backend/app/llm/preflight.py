"""Run the same simulated road-closure prompt through both ADK model paths."""

import asyncio
import json
import logging
import os
import re
from importlib.metadata import version
from time import monotonic
from typing import Annotated, Literal

from google.adk.agents import LlmAgent
from google.adk.models.google_llm import Gemini
from google.adk.models.lite_llm import LiteLlm
from google.adk.runners import InMemoryRunner
from google.genai import types
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.config import Settings

Provider = Literal["groq", "command_code", "gemini"]

SCENARIO = (
    "This is a simulation. Bridge edge key 0 is blocked at the junction. "
    "Parallel edge key 1 is open and the route engine has approved the bypass. "
    "Return a JSON object with action set to reroute and a one-sentence summary "
    "that explains the approved detour. Do not supply a new route or ETA."
)


class DecisionProbe(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    action: Literal["reroute"]
    summary: Annotated[str, Field(min_length=1, max_length=250)]


class ProbeResult(BaseModel):
    provider: Provider
    configured_model: str
    status: Literal["passed", "missing_credential", "failed"]
    schema_valid: bool = False
    reported_model: str | None = None
    elapsed_ms: int | None = None
    error_type: str | None = None
    http_status: int | None = None


async def run_agent(model: Gemini | LiteLlm) -> str | None:
    agent = LlmAgent(
        name="route_preflight",
        model=model,
        instruction="Use only the supplied simulated facts. Return just the requested JSON object.",
    )
    async with InMemoryRunner(agent=agent) as runner:
        session = await runner.session_service.create_session(
            app_name=runner.app_name, user_id="preflight"
        )
        message = types.Content(role="user", parts=[types.Part(text=SCENARIO)])
        async for event in runner.run_async(
            user_id=session.user_id, session_id=session.id, new_message=message
        ):
            if event.error_code:
                raise RuntimeError("ADK returned an error event")
            if event.is_final_response() and event.content:
                output = "".join(
                    part.text or "" for part in (event.content.parts or []) if not part.thought
                ).strip()
                if output:
                    if output.startswith("```json\n") and output.endswith("\n```"):
                        output = output[8:-4]
                    DecisionProbe.model_validate_json(output)
                    reported = event.model_version
                    if reported and re.fullmatch(r"[a-zA-Z0-9_./-]{1,120}", reported):
                        return reported
                    return None
    raise RuntimeError("ADK returned no final response")


async def probe_groq(settings: Settings) -> ProbeResult:
    key = settings.groq_api_key
    model_id = settings.groq_model
    if key is None:
        return ProbeResult(
            provider="groq", configured_model=model_id, status="missing_credential"
        )
    started = monotonic()
    try:
        import httpx

        async with asyncio.timeout(12):
            async with httpx.AsyncClient(timeout=8) as client:
                response = await client.post(
                    f"{settings.groq_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {key.get_secret_value()}"},
                    json={
                        "model": model_id,
                        "messages": [
                            {
                                "role": "system",
                                "content": (
                                    "Use only the supplied simulated facts. Return just the "
                                    "requested JSON object."
                                ),
                            },
                            {"role": "user", "content": SCENARIO},
                        ],
                        "temperature": 0,
                        "max_tokens": 200,
                    },
                )
                response.raise_for_status()
                data = response.json()
        output = str(data["choices"][0]["message"]["content"]).strip()
        output = re.sub(r"^```(?:json)?\s*|\s*```$", "", output)
        DecisionProbe.model_validate_json(output)
        return ProbeResult(
            provider="groq",
            configured_model=model_id,
            status="passed",
            schema_valid=True,
            reported_model=str(data.get("model") or model_id),
            elapsed_ms=round((monotonic() - started) * 1000),
        )
    except Exception as error:
        status = getattr(getattr(error, "response", None), "status_code", None)
        return ProbeResult(
            provider="groq",
            configured_model=model_id,
            status="failed",
            elapsed_ms=round((monotonic() - started) * 1000),
            error_type=type(error).__name__,
            http_status=status if isinstance(status, int) else None,
        )


async def probe(provider: Provider, settings: Settings) -> ProbeResult:
    os.environ["LITELLM_LOCAL_MODEL_COST_MAP"] = "true"
    if provider == "groq":
        return await probe_groq(settings)
    if provider == "command_code":
        key = settings.command_code_api_key
        model_id = settings.command_code_model
    else:
        key = settings.google_api_key
        model_id = settings.gemini_model

    if key is None:
        return ProbeResult(provider=provider, configured_model=model_id, status="missing_credential")

    started = monotonic()
    try:
        model: Gemini | LiteLlm
        if provider == "command_code":
            model = LiteLlm(
                model=f"openai/{model_id}",
                api_base=settings.command_code_base_url,
                api_key=key.get_secret_value(),
                timeout=8,
                num_retries=0,
            )
        else:
            # This is a standalone process. Force the direct Gemini API instead of cloud ADC.
            os.environ.pop("GEMINI_API_KEY", None)
            os.environ["GOOGLE_API_KEY"] = key.get_secret_value()
            os.environ["GOOGLE_GENAI_USE_VERTEXAI"] = "false"
            os.environ["GOOGLE_GENAI_USE_ENTERPRISE"] = "false"
            model = Gemini(model=model_id)
        async with asyncio.timeout(12):
            reported_model = await run_agent(model)
    except Exception as error:
        code = getattr(error, "status_code", getattr(error, "code", None))
        return ProbeResult(
            provider=provider,
            configured_model=model_id,
            status="failed",
            elapsed_ms=round((monotonic() - started) * 1000),
            error_type=type(error).__name__,
            http_status=code if isinstance(code, int) else None,
        )
    return ProbeResult(
        provider=provider,
        configured_model=model_id,
        status="passed",
        schema_valid=True,
        reported_model=reported_model,
        elapsed_ms=round((monotonic() - started) * 1000),
    )


async def main() -> int:
    # Provider SDK errors can contain request details. Only emit the safe result model.
    logging.disable(logging.CRITICAL)
    try:
        settings = Settings()
    except ValidationError:
        print(json.dumps({"status": "invalid_settings"}))
        return 2

    providers: tuple[Provider, ...] = ("groq", "command_code", "gemini")
    results = [await probe(provider, settings) for provider in providers]
    packages = ("google-adk", "google-genai", "litellm")
    print(
        json.dumps(
            {
                "sdk_versions": {name: version(name) for name in packages},
                "results": [result.model_dump(exclude_none=True) for result in results],
            },
            indent=2,
        )
    )
    return 0 if all(result.status == "passed" for result in results) else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
