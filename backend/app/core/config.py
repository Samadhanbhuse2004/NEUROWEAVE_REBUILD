from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: str = "development"
    max_upload_mb: int = 20
    private_upload_dir: str = "private_uploads"
    cors_origins: str = "http://localhost:3000,http://localhost:3001"
    enable_uploads: bool = False
    database_url: str = "postgresql+psycopg://localhost/neuroweave_dev"
    jwt_secret: str = "dev-only-change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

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
