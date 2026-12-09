"""FaraPayamak transactional OTP delivery using the approved service pattern."""
from __future__ import annotations

import logging

import httpx

from app.config import settings

logger = logging.getLogger("mavela.sms")
_ENDPOINT = "https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber"


class SMSDeliveryError(RuntimeError):
    """Raised when FaraPayamak rejects or cannot process an SMS request."""


async def send_login_otp(phone_number: str, code: str) -> None:
    """Send the single positional template variable to the approved pattern.

    Pattern 612675 is: «ماولایی عزیز، کد تأیید شما {0} می‌باشد...».
    The API's `text` field therefore contains only the OTP value.
    """
    username = settings.FARAPAYAMAK_USERNAME.strip()
    api_key = settings.FARAPAYAMAK_API_KEY.strip()
    body_id = settings.FARAPAYAMAK_OTP_BODY_ID

    if not username or not api_key or not body_id:
        raise SMSDeliveryError("تنظیمات اتصال فراپیامک کامل نیست")
    if len(code) != 6 or not code.isdigit():
        raise SMSDeliveryError("کد یکبارمصرف قالب معتبر ندارد")

    payload = {
        "username": username,
        "password": api_key,
        "to": phone_number,
        "text": code,
        "bodyId": body_id,
    }

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(12.0, connect=5.0)) as client:
            response = await client.post(
                _ENDPOINT,
                json=payload,
                headers={"Content-Type": "application/json; charset=utf-8"},
            )
            response.raise_for_status()
            result = response.json()
    except (httpx.TimeoutException, httpx.TransportError) as exc:
        logger.warning("FaraPayamak transport failure: %s", type(exc).__name__)
        raise SMSDeliveryError("ارتباط با سرویس پیامکی برقرار نشد") from exc
    except (ValueError, httpx.DecodingError) as exc:
        logger.warning("FaraPayamak returned an unreadable response")
        raise SMSDeliveryError("پاسخ سرویس پیامکی قابل خواندن نیست") from exc

    if not isinstance(result, dict):
        raise SMSDeliveryError("ساختار پاسخ سرویس پیامکی نامعتبر است")

    try:
        ret_status = int(result.get("RetStatus", 0))
    except (TypeError, ValueError):
        ret_status = 0

    if ret_status != 1:
        # Never log the API key, OTP, full response body, or recipient number.
        value = str(result.get("Value", ""))[:16]
        logger.warning("FaraPayamak rejected OTP request ret_status=%s value=%s", ret_status, value)
        raise SMSDeliveryError(f"فراپیامک درخواست را نپذیرفت (کد {ret_status})")

    logger.info("FaraPayamak accepted OTP request")
