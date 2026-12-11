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

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()

if settings.app_env == "production" and settings.jwt_secret == "dev-only-change-me":
    raise RuntimeError("JWT_SECRET must be set when APP_ENV=production")
