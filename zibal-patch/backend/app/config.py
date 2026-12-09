from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_WEAK_SECRET_MARKERS = ("change_this", "change_me", "changeme", "example", "your_secret")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # development | production
    ENVIRONMENT: str = "development"

    DATABASE_URL: str
    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    BACKEND_CORS_ORIGINS: str = "http://localhost"

    # --- SMTP ---
    SMTP_HOST: str = "localhost"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_USE_TLS: bool = True
    SMTP_FROM_EMAIL: str = "no-reply@example.com"

    # FaraPayamak OTP: kept disabled until the approved bodyId is available.
    FARAPAYAMAK_USERNAME: str = ""
    FARAPAYAMAK_API_KEY: str = ""
    FARAPAYAMAK_OTP_BODY_ID: str = ""

    # --- پرداخت کارت‌به‌کارت ---
    # مهلت ارسال رسید پس از ثبت سفارش، و زمان هشدار پیش از پایان مهلت (دقیقه)
    RECEIPT_WINDOW_MINUTES: int = 60
    RECEIPT_WARNING_MINUTES: int = 10

    # --- Postex (محاسبه هزینه ارسال) ---
    POSTEX_API_KEY: str = ""
    POSTEX_BASE_URL: str = "https://api.postex.ir"

    # --- درگاه زیبال ---
    # مقدار «zibal» یعنی حالت آزمایشی زیبال؛ برای فروش واقعی مرچنت‌کد واقعی بگذارید.
    ZIBAL_MERCHANT: str = ""
    # آدرس عمومی سایت (برای callback و بازگشت کاربر)، مثلاً https://mavela.ir
    SITE_URL: str = ""

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.strip().lower() in {"production", "prod"}

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.BACKEND_CORS_ORIGINS.split(",") if o.strip()]

    @property
    def site_url(self) -> str:
        base = self.SITE_URL.strip().rstrip("/")
        if base:
            return base
        origins = self.cors_origins_list
        return origins[0].rstrip("/") if origins else "http://localhost"

    @property
    def zibal_callback_url(self) -> str:
        return f"{self.site_url}/api/payments/online/callback"

    @model_validator(mode="after")
    def validate_production_security(self):
        """در production با تنظیمات ناامن، برنامه عمداً بالا نمی‌آید."""
        if not self.is_production:
            return self

        problems: list[str] = []

        secret = self.JWT_SECRET_KEY
        if len(secret) < 32 or any(m in secret.lower() for m in _WEAK_SECRET_MARKERS):
            problems.append(
                "JWT_SECRET_KEY ضعیف یا نمونه است (حداقل ۳۲ نویسهٔ تصادفی لازم است؛ "
                "مثلاً: openssl rand -hex 32)"
            )

        origins = self.cors_origins_list
        if not origins or "*" in origins:
            problems.append("BACKEND_CORS_ORIGINS در production نباید خالی یا * باشد")
        elif any(not o.startswith("https://") for o in origins):
            problems.append("همهٔ مبدأهای BACKEND_CORS_ORIGINS در production باید https:// باشند")

        if problems:
            raise ValueError("تنظیمات ناامن برای production: " + "؛ ".join(problems))
        return self


settings = Settings()
