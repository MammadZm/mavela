"""کلاینت ساده‌ی زیبال (request / verify). مبلغ‌ها در این فایل ریال‌اند."""
import asyncio
import json
import re
import urllib.error
import urllib.request

from app.config import settings

ZIBAL_BASE = "https://gateway.zibal.ir"

_REQUEST_ERRORS = {
    102: "مرچنت‌کد زیبال یافت نشد",
    103: "مرچنت‌کد زیبال غیرفعال است",
    104: "مرچنت‌کد زیبال نامعتبر است",
    105: "مبلغ پرداخت کمتر از حداقل مجاز درگاه است",
    106: "آدرس بازگشت (callback) نامعتبر است",
    113: "مبلغ پرداخت از سقف مجاز درگاه بیشتر است",
}


class ZibalError(Exception):
    def __init__(self, message: str, result: int | None = None):
        super().__init__(message)
        self.message = message
        self.result = result


def is_configured() -> bool:
    return bool(settings.ZIBAL_MERCHANT.strip())


def is_sandbox() -> bool:
    return settings.ZIBAL_MERCHANT.strip().lower() == "zibal"


def start_url(track_id: str) -> str:
    return f"{ZIBAL_BASE}/start/{track_id}"


def _post(path: str, body: dict, timeout: int = 20) -> dict:
    req = urllib.request.Request(
        ZIBAL_BASE + path,
        method="POST",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8") or "null")
    except urllib.error.HTTPError as exc:
        raise ZibalError(f"خطای زیبال ({exc.code})") from None
    except (urllib.error.URLError, TimeoutError, OSError):
        raise ZibalError("ارتباط با زیبال برقرار نشد") from None
    except ValueError:
        raise ZibalError("پاسخ نامعتبر از زیبال") from None
    if not isinstance(data, dict):
        raise ZibalError("پاسخ نامعتبر از زیبال")
    return data


async def create_transaction(
    *, amount_rial: int, order_id: str, callback_url: str, description: str, mobile: str | None = None
) -> str:
    """تراکنش جدید می‌سازد و trackId را برمی‌گرداند."""
    body = {
        "merchant": settings.ZIBAL_MERCHANT.strip(),
        "amount": int(amount_rial),
        "callbackUrl": callback_url,
        "description": description,
        "orderId": order_id,
    }
    if mobile and re.fullmatch(r"09\d{9}", mobile):
        body["mobile"] = mobile
    data = await asyncio.to_thread(_post, "/v1/request", body)
    result = data.get("result")
    if result != 100 or not data.get("trackId"):
        raise ZibalError(_REQUEST_ERRORS.get(result, "ساخت تراکنش در زیبال ناموفق بود"), result)
    return str(data["trackId"])


async def verify_transaction(track_id: str) -> dict:
    """نتیجه‌ی verify را برمی‌گرداند؛ result برابر ۱۰۰ (تازه تأیید شد) یا ۲۰۱ (قبلاً تأیید شده) یعنی موفق."""
    body = {"merchant": settings.ZIBAL_MERCHANT.strip(), "trackId": int(track_id)}
    return await asyncio.to_thread(_post, "/v1/verify", body)
