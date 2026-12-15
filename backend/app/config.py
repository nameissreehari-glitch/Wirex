from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=PROJECT_ROOT / ".env", env_prefix="RUVIEW_", extra="ignore")

    database_path: str = "backend/ruview.sqlite3"
    admin_password: str = ""
    auth_secret: str = ""
    local_only: bool = True
    live_source_enabled: bool = False


settings = Settings()
