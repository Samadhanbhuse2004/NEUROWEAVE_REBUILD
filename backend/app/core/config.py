import os
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: str = "development"
    max_upload_mb: int = 20
    private_upload_dir: str = "private_uploads"
    vault_storage_backend: Literal["local", "s3"] = "local"
    object_storage_endpoint_url: str | None = None
    object_storage_region: str = "auto"
    object_storage_bucket: str | None = None
    object_storage_access_key_id: str | None = None
    object_storage_secret_access_key: str | None = None
    object_storage_prefix: str = "neuroweave/private"
    cors_origins: str = "http://localhost:3000,http://localhost:3001"
    public_app_origin: str = "https://neuroweave-rebuild.vercel.app"
    enable_uploads: bool = False
    enable_eeg_analysis: bool = False
    enable_research_inspection: bool = False
    enable_ocr: bool = False
    database_url: str = "postgresql+psycopg://localhost/neuroweave_dev"
    db_pool_size: int = Field(default=5, ge=1, le=20)
    db_max_overflow: int = Field(default=5, ge=0, le=20)
    db_pool_timeout_seconds: int = Field(default=30, ge=5, le=120)
    jwt_secret: str = "dev-only-change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    session_cookie_name: str = "neuroweave_session"
    session_expire_minutes: int = Field(default=60, gt=0)
    session_cookie_secure: bool = False
    session_cookie_samesite: Literal["lax", "strict", "none"] = "lax"

    # OAuth credentials are server-only. Provider login is hidden until both values exist.
    google_client_id: str | None = None
    google_client_secret: str | None = None
    github_client_id: str | None = None
    github_client_secret: str | None = None
    linkedin_client_id: str | None = None
    linkedin_client_secret: str | None = None

    # Optional operator-configured Ollama endpoint for evidence-grounded research answers.
    ollama_base_url: str | None = None
    ollama_model: str = "qwen2.5:7b"
    ollama_timeout_seconds: int = Field(default=90, ge=5, le=300)

    @field_validator("database_url")
    @classmethod
    def _psycopg_driver(cls, v: str) -> str:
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
    if settings.enable_uploads:
        if settings.vault_storage_backend != "s3":
            raise RuntimeError(
                "ENABLE_UPLOADS requires VAULT_STORAGE_BACKEND=s3 in production"
            )
        required_storage_values = {
            "OBJECT_STORAGE_BUCKET": settings.object_storage_bucket,
            "OBJECT_STORAGE_ACCESS_KEY_ID": settings.object_storage_access_key_id,
            "OBJECT_STORAGE_SECRET_ACCESS_KEY": settings.object_storage_secret_access_key,
        }
        missing_storage_values = [name for name, value in required_storage_values.items() if not value]
        if missing_storage_values:
            raise RuntimeError(
                "Private Vault storage is incomplete; configure: "
                + ", ".join(missing_storage_values)
            )
        endpoint = settings.object_storage_endpoint_url
        if endpoint and not endpoint.startswith("https://"):
            raise RuntimeError(
                "OBJECT_STORAGE_ENDPOINT_URL must use HTTPS in production"
            )


validate_production_settings()
