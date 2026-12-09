"""Backend settings shared by local development and provider checks."""

from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]
COMMAND_CODE_BASE_URL = "https://api.commandcode.ai/provider/v1"
COMMAND_CODE_MODEL = "deepseek/deepseek-v4.1-flash"
GROQ_BASE_URL = "https://api.groq.com/openai/v1"
GROQ_MODEL = "qwen/qwen3.8-27b"

RunMode = Literal[
    "live_groq", "live_deepseek", "live_gemini", "offline_sim", "replay"
]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_ignore_empty=True,
        extra="ignore",
        hide_input_in_errors=True,
    )

    groq_api_key: SecretStr | None = None
    groq_base_url: str = GROQ_BASE_URL
    groq_model: str = GROQ_MODEL
    command_code_api_key: SecretStr | None = None
    command_code_base_url: str = COMMAND_CODE_BASE_URL
    command_code_model: str = COMMAND_CODE_MODEL
    google_api_key: SecretStr | None = None
    gemini_model: str = "gemini-2.5-flash"
    app_env: Literal["development", "production"] = "development"
    cors_origins: str = "http://127.0.0.1:5173,http://localhost:5173"
    cors_origin_regex: str | None = None
    rate_limit_per_minute: Annotated[int, Field(ge=0)] = 60
    max_request_bytes: Annotated[int, Field(ge=1024)] = 65_536
    max_sse_connections: Annotated[int, Field(ge=0)] = 8
    max_idempotency_key_length: Annotated[int, Field(ge=16)] = 128
    approval_threshold_paise: Annotated[int, Field(ge=0)] = 5_000_000
    replan_debounce_sim_ms: Annotated[int, Field(ge=0)] = 1_000
    replan_min_gain: Annotated[float, Field(ge=0, le=1)] = 0.05
    weather_sample_interval_ms: Annotated[int, Field(gt=0)] = 3_600_000
    weather_risk_precip_mm: Annotated[float, Field(ge=0)] = 5.0
    weather_risk_bps: Annotated[int, Field(ge=0, le=10_000)] = 2_500
    replay: bool = False
    bound_graph: bool = True
    database_path: Path = PROJECT_ROOT / "data" / "surgeai.sqlite"
    frontend_dist: Path | None = None

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def production(self) -> bool:
        return self.app_env == "production"
