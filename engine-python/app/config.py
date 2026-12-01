from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "F1 Race Control Engine"
    data_dir: Path = Path(__file__).resolve().parent.parent / "data"
    data_mode: Literal["hybrid", "offline", "live"] = "hybrid"
    openf1_base_url: str = "https://api.openf1.org/v1"
    redis_host: str = "localhost"
    redis_port: int = 6379
    http_timeout_sec: float = 15.0
    ai_provider: Literal["openrouter", "cerebras"] = "openrouter"
    cerebras_api_key: str = ""
    openrouter_api_key: str = ""
    openrouter_model: str = "openrouter/free"
    copilot_demo_daily_limit: int = 20
    copilot_allow_paid_server_models: bool = False


def get_settings() -> Settings:
    return Settings()
