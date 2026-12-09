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

    async def _invoke(
        self, role: Role, action: str, facts: dict[str, Any], mode: RunMode
    ) -> tuple[str, Provider, str]:
        from google.adk.agents import LlmAgent
        from google.adk.models.google_llm import Gemini
        from google.adk.models.lite_llm import LiteLlm
        from google.adk.runners import InMemoryRunner
        from google.genai import types

        if mode == "live_deepseek":
            key = self.settings.command_code_api_key
            if key is None:
                raise RuntimeError("Command Code credential is missing")
            provider: Provider = "command_code"
            model_id = self.settings.command_code_model
            model: Gemini | LiteLlm = LiteLlm(
                model=f"openai/{model_id}",
                api_base=self.settings.command_code_base_url,
                api_key=key.get_secret_value(),
                timeout=4,
                num_retries=0,
            )
        elif mode == "live_gemini":
            key = self.settings.google_api_key
            if key is None:
                raise RuntimeError("Gemini credential is missing")
            provider = "gemini"
            model_id = self.settings.gemini_model
            os.environ["GOOGLE_API_KEY"] = key.get_secret_value()
            os.environ["GOOGLE_GENAI_USE_VERTEXAI"] = "false"
            os.environ["GOOGLE_GENAI_USE_ENTERPRISE"] = "false"
            model = Gemini(model=model_id)
        else:
            raise RuntimeError(f"{mode} does not use a live provider")

        prompt = {
            "role": role,
            "action": action,
            "facts": facts,
            "response_schema": {
                "summary": "one evidence-based sentence, maximum 250 characters",
            },
            "constraints": [
                "Return strict JSON with a summary key and no prose outside JSON.",
                "Do not invent identifiers, quantities, availability, routes, or ETAs.",
                "The deterministic engine has already validated every safety decision.",
            ],
        }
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
                    ).strip()
                    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
                    reported = event.model_version
                    return text, provider, reported or model_id
        raise RuntimeError("ADK returned no final response")


def validate_facts_json(facts: dict[str, Any]) -> str:
    return json.dumps(facts, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
