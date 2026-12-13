from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Adivinha?"
    DATABASE_URL: str = "postgresql+asyncpg://advinha:advinha@advinha-db:5432/advinha"
    JWT_SECRET: str = "dev-insecure-secret-change-in-prod"
    PUBLIC_BASE_URL: str = "https://adivinha.curio.ia.br"
    CORS_ORIGINS: str = (
        "https://adivinha.curio.ia.br,"
        "https://www.adivinha.curio.ia.br,"
        "capacitor://localhost,"
        "http://localhost,"
        "https://localhost,"
        "http://localhost:5173,"
        "http://127.0.0.1:8096"
    )
    IS_TESTING: bool = False
    COOKIE_SECURE: bool = False  # True behind HTTPS/Cloudflare when request scheme/header is https

    # SMTP (Stalwart internal curio-mail:587)
    SMTP_HOST: str = "curio-mail"
    SMTP_PORT: int = 587
    SMTP_USE_TLS: bool = False
    SMTP_START_TLS: bool = False
    SMTP_USERNAME: str = "adivinha@curio.ia.br"
    SMTP_PASSWORD: str = ""
    SMTP_FROM_NAME: str = "Adivinha?"
    SMTP_FROM_EMAIL: str = "adivinha@curio.ia.br"
    SMTP_EXTERNAL_HOURLY_LIMIT: int = 35

    # Evolution API (WhatsApp)
    EVOLUTION_API_URL: str = "http://curio-evolution-api:8080"
    EVOLUTION_API_KEY: str = ""
    EVOLUTION_INSTANCE: str = "Advinha"

    # Optional SMS Adapter (none | twilio | webhook)
    SMS_PROVIDER: str = "none"
    TWILIO_ACCOUNT_SID: str = ""
    TWILIO_AUTH_TOKEN: str = ""
    TWILIO_FROM_NUMBER: str = ""
    SMS_WEBHOOK_URL: str = ""
    SMS_WEBHOOK_TOKEN: str = ""

    # Mobile Deep Links
    APPLE_TEAM_ID: str = ""
    ANDROID_SHA256_FINGERPRINT: str = ""

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
