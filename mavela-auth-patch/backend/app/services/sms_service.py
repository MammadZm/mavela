"""SMS adapter placeholder for the approved FaraPayamak pattern.

The provider is intentionally disabled until the approved bodyId and the exact
account API configuration are supplied. No credentials are hard-coded.
"""
from app.config import settings

async def send_login_otp(phone_number: str, code: str) -> None:
    if not settings.FARAPAYAMAK_USERNAME or not settings.FARAPAYAMAK_API_KEY or not settings.FARAPAYAMAK_OTP_BODY_ID:
        raise RuntimeError("ارسال پیامک OTP هنوز فعال نشده است؛ تنظیمات فراپیامک و bodyId تأییدشده لازم است")
    # The exact template endpoint/transport is deliberately not guessed.
    # Configure only after confirming the account-specific REST/template method
    # with FaraPayamak; until then OTP login stays safely disabled.
    raise RuntimeError("درگاه الگوی فراپیامک هنوز پیکربندی نهایی نشده است")
