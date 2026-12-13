import os
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: str = "development"
    max_upload_mb: int = 20
    private_upload_dir: str = "private_uploads"
    cors_origins: str = "http://localhost:3000,http://localhost:3001"
    public_app_origin: str = "https://neuroweave-rebuild.vercel.app"
    enable_uploads: bool = False
    # EEG signal analysis is temporary processing and does not require private-vault storage.
    enable_eeg_analysis: bool = False
    # Temporary MRI/PDF processing; does not activate persistent Vault uploads.
    enable_research_inspection: bool = False
    enable_ocr: bool = False
    database_url: str = "postgresql+psycopg://localhost/neuroweave_dev"
    jwt_secret: str = "dev-only-change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    session_cookie_name: str = "neuroweave_session"
    session_expire_minutes: int = Field(default=60, gt=0)
    session_cookie_secure: bool = False
    session_cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    ollama_base_url: str | None = None
    ollama_model: str = "qwen2.5:7b"
    ollama_timeout_seconds: int = Field(default=90, ge=5, le=300)

    @field_validator("database_url")
    @classmethod
    def _psycopg_driver(cls, v: str) -> str:
        # Railway supplies postgresql:// or postgres://; SQLAlchemy needs the psycopg (v3) driver name.
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+psycopg://" + v[len(prefix):]
        return v

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()

INSECURE_JWT_SECRETS = {
    "",
    "change-me",
    "dev-only-change-me",
    "replace-with-generated-secret",
}


def validate_production_settings() -> None:
    app_env = settings.app_env.strip().lower()
    jwt_secret = settings.jwt_secret.strip()
    railway_deployment = bool(
        os.getenv("RAILWAY_ENVIRONMENT")
        or os.getenv("RAILWAY_PROJECT_ID")
        or os.getenv("RAILWAY_SERVICE_ID")
    )

    if app_env != "production" and not railway_deployment:
        return
    if jwt_secret.lower() in INSECURE_JWT_SECRETS:
        raise RuntimeError(
            "JWT_SECRET must be set to a secure value when APP_ENV=production"
        )
    if len(jwt_secret) < 32:
        raise RuntimeError(
            "JWT_SECRET must be at least 32 characters when APP_ENV=production"
        )
    if not settings.session_cookie_secure:
        raise RuntimeError(
            "SESSION_COOKIE_SECURE must be true when APP_ENV=production"
        )


validate_production_settings()
