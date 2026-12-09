"""Bounded model narration with one retry and deterministic fallback."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from dataclasses import dataclass
from typing import Any, Literal

from app.config import Settings
from app.llm.schemas import Advice
from app.models.enums import DecisionSource, Provider, RunMode

Role = Literal["Hazard", "Fleet", "Supplier", "Route", "Dispatcher"]


def _clean_json_text(text: str) -> str:
    return re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip())


@dataclass
class Narrative:
    summary: str
    source: DecisionSource
    provider: Provider | None
    model_id: str | None
    attempts: int
    valid_responses: int
    fallback: bool


class Narrator:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def explain(
        self,
        *,
        role: Role,
        action: str,
        facts: dict[str, Any],
        fallback_summary: str,
        mode: RunMode,
    ) -> Narrative:
        if mode == "offline_sim" or mode == "replay":
            return Narrative(
                summary=fallback_summary,
                source="rule",
                provider=None,
                model_id=None,
                attempts=0,
                valid_responses=0,
                fallback=False,
            )

        attempts = 0
        last_error: Exception | None = None
        for attempt in range(2):
            attempts += 1
            try:
                summary, provider, model_id = asyncio.run(
                    self._invoke(role, action, facts, mode)
                )
                validated = Advice.model_validate_json(summary)
                last_error = None
            except Exception as error:
                last_error = error
                continue
            if validated.summary:
                return Narrative(
                    summary=validated.summary,
                    source="llm",
                    provider=provider,
                    model_id=model_id,
                    attempts=attempts,
                    valid_responses=1,
                    fallback=False,
                )
        logging.getLogger(__name__).info(
            "model narration fell back for role=%s action=%s error=%s",
            role,
            action,
            type(last_error).__name__ if last_error else "invalid_response",
        )
        return Narrative(
            summary=fallback_summary,
            source="fallback",
            provider=None,
            model_id=None,
            attempts=attempts,
            valid_responses=0,
            fallback=True,
        )

    def _prompt(
        self, role: Role, action: str, facts: dict[str, Any]
    ) -> dict[str, Any]:
        return {
            "role": role,
            "action": action,
            "facts": facts,
            "response_schema": {
                "summary": "one evidence-based sentence, maximum 250 characters",
            },
            "constraints": [
                "Return JSON with exactly one permitted key: summary.",
                "Do not return markdown fences, prose, IDs, or any extra key.",
                "Do not invent identifiers, quantities, availability, routes, or ETAs.",
                "The deterministic engine has already validated every safety decision.",
            ],
        }

    async def _invoke(
        self, role: Role, action: str, facts: dict[str, Any], mode: RunMode
    ) -> tuple[str, Provider, str]:
        prompt = self._prompt(role, action, facts)
        if mode == "live_groq":
            groq_primary_error: Exception | None = None
            if self.settings.groq_api_key is not None:
                try:
                    return await self._invoke_groq_http(
                        prompt, self.settings.groq_api_key.get_secret_value()
                    )
                except Exception as error:
                    groq_primary_error = error
                    response = getattr(error, "response", None)
                    status = getattr(response, "status_code", None)
                    detail = getattr(response, "text", "")[:300]
                    logging.getLogger(__name__).info(
                        "Groq primary unavailable role=%s action=%s type=%s status=%s detail=%s",
                        role,
                        action,
                        type(error).__name__,
                        status,
                        detail,
                    )
            try:
                return await self._invoke_command_code(role, prompt)
            except Exception:
                if groq_primary_error is not None:
                    raise groq_primary_error
                raise
        if mode == "live_deepseek":
            return await self._invoke_command_code(role, prompt)
        if mode == "live_gemini":
            if self.settings.google_api_key is None:
                raise RuntimeError("Gemini credential is missing")
            return await self._invoke_adk(role, prompt, mode)
        raise RuntimeError(f"{mode} does not use a live provider")

    async def _invoke_command_code(
        self, role: Role, prompt: dict[str, Any]
    ) -> tuple[str, Provider, str]:
        key = self.settings.command_code_api_key
        if key is None:
            raise RuntimeError("Command Code credential is missing")
        try:
            return await self._invoke_command_code_http(prompt, key.get_secret_value())
        except Exception:
            return await self._invoke_adk(role, prompt, "live_deepseek")

    async def _invoke_groq_http(
        self, prompt: dict[str, Any], key: str
    ) -> tuple[str, Provider, str]:
        import httpx

        model_id = self.settings.groq_model
        url = f"{self.settings.groq_base_url.rstrip('/')}/chat/completions"
        payload = {
            "model": model_id,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "Explain only the supplied completed decision. Return JSON with "
                        "exactly one key named summary and no other text."
                    ),
                },
                {"role": "user", "content": json.dumps(prompt, separators=(",", ":"))},
            ],
            "temperature": 0,
            "max_tokens": 400,
        }
        async with asyncio.timeout(5):
            async with httpx.AsyncClient(timeout=4) as client:
                response = await client.post(
                    url,
                    headers={"Authorization": f"Bearer {key}"},
                    json=payload,
                )
                response.raise_for_status()
                data = response.json()
        content = data["choices"][0]["message"]["content"]
        reported = data.get("model") or model_id
        return _clean_json_text(str(content)), "groq", str(reported)

    async def _invoke_command_code_http(
        self, prompt: dict[str, Any], key: str
    ) -> tuple[str, Provider, str]:
        import httpx

        model_id = self.settings.command_code_model
        url = f"{self.settings.command_code_base_url.rstrip('/')}/chat/completions"
        payload = {
            "model": model_id,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "Explain only the supplied completed decision. Return JSON with "
                        "exactly one key named summary and no other text."
                    ),
                },
                {"role": "user", "content": json.dumps(prompt, separators=(",", ":"))},
            ],
            "temperature": 0,
            "max_tokens": 400,
        }
        async with asyncio.timeout(5):
            async with httpx.AsyncClient(timeout=4) as client:
                response = await client.post(
                    url,
                    headers={"Authorization": f"Bearer {key}"},
                    json=payload,
                )
                response.raise_for_status()
                data = response.json()
        content = data["choices"][0]["message"]["content"]
        reported = data.get("model") or model_id
        return _clean_json_text(str(content)), "command_code", str(reported)

    async def _invoke_adk(
        self, role: Role, prompt: dict[str, Any], mode: RunMode
    ) -> tuple[str, Provider, str]:
        os.environ["LITELLM_LOCAL_MODEL_COST_MAP"] = "true"
        from google.adk.agents import LlmAgent
        from google.adk.models.google_llm import Gemini
        from google.adk.models.lite_llm import LiteLlm
        from google.adk.runners import InMemoryRunner
        from google.genai import types

        if mode == "live_deepseek":
            key = self.settings.command_code_api_key
            assert key is not None
            provider: Provider = "command_code"
            model_id = self.settings.command_code_model
            model: Gemini | LiteLlm = LiteLlm(
                model=f"openai/{model_id}",
                api_base=self.settings.command_code_base_url,
                api_key=key.get_secret_value(),
                timeout=4,
                num_retries=0,
            )
        else:
            key = self.settings.google_api_key
            assert key is not None
            provider = "gemini"
            model_id = self.settings.gemini_model
            os.environ["GOOGLE_API_KEY"] = key.get_secret_value()
            os.environ["GOOGLE_GENAI_USE_VERTEXAI"] = "false"
            os.environ["GOOGLE_GENAI_USE_ENTERPRISE"] = "false"
            model = Gemini(model=model_id)

        agent = LlmAgent(
            name=f"{role.lower()}_advisor",
            model=model,
            instruction=(
                "You explain a completed emergency-logistics decision. Use only the supplied facts. "
                "Return strict JSON with a summary key. Never claim authority over the decision."
            ),
        )
        async with InMemoryRunner(agent=agent) as runner:
            session = await runner.session_service.create_session(
                app_name=runner.app_name, user_id="reliefswarm"
            )
            message = types.Content(
                role="user", parts=[types.Part(text=json.dumps(prompt, separators=(",", ":")))]
            )
            async for event in runner.run_async(
                user_id=session.user_id,
                session_id=session.id,
                new_message=message,
            ):
                if event.error_code:
                    raise RuntimeError("ADK returned an error event")
                if event.is_final_response() and event.content:
                    text = "".join(
                        part.text or ""
                        for part in (event.content.parts or [])
                        if not part.thought
                    )
                    text = _clean_json_text(text)
                    reported = event.model_version
                    return text, provider, reported or model_id
        raise RuntimeError("ADK returned no final response")


def validate_facts_json(facts: dict[str, Any]) -> str:
    return json.dumps(facts, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
