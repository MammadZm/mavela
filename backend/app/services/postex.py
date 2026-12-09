"""کلاینت ساده‌ی پستکس. کلید فقط از تنظیمات سرور (POSTEX_API_KEY) خوانده می‌شود."""
import asyncio
import json
import math
import urllib.error
import urllib.parse
import urllib.request

from app.config import settings


class PostexError(Exception):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.message = message
        self.status = status


def _request(method: str, path: str, body: dict | None = None, timeout: int = 25):
    key = settings.POSTEX_API_KEY
    if not key:
        raise PostexError("کلید پستکس روی سرور تنظیم نشده است")
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(
        settings.POSTEX_BASE_URL.rstrip("/") + path,
        method=method,
        data=data,
        headers={"x-api-key": key, "Content-Type": "application/json", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", "replace")
        msg = ""
        try:
            payload = json.loads(raw)
            if isinstance(payload, dict):
                msg = payload.get("Message") or payload.get("message") or ""
        except ValueError:
            pass
        raise PostexError(msg or f"خطای پستکس ({exc.code})", status=exc.code) from None
    except (urllib.error.URLError, TimeoutError, OSError):
        raise PostexError("ارتباط با پستکس برقرار نشد") from None
    except ValueError:
        raise PostexError("پاسخ نامعتبر از پستکس") from None


async def request(method: str, path: str, body: dict | None = None):
    return await asyncio.to_thread(_request, method, path, body)


async def search_cities(keyword: str, direction: str = "to") -> list[dict]:
    path = f"/api/v1/locality/cities/{direction}/all?keyword=" + urllib.parse.quote(keyword)
    data = await request("GET", path)
    if not isinstance(data, list):
        return []
    return [
        {
            "city_id": int(c["city_id"]),
            "city_name": c.get("city_name", ""),
            "province_name": c.get("province_name", ""),
            "full_name": c.get("full_name", ""),
        }
        for c in data[:30]
        if isinstance(c, dict) and "city_id" in c
    ]


async def list_services() -> list[dict]:
    data = await request("GET", "/api/v1/shipping-methods")
    items = data.get("data", []) if isinstance(data, dict) else []
    return [
        {
            "courier_code": x.get("courierCode"),
            "service_type": x.get("courierServiceCode"),
            "label": (x.get("courierServiceName") or "").strip(),
        }
        for x in items
        if x.get("isActive") and x.get("courierCode") and x.get("courierServiceCode")
    ]


async def list_boxes() -> list[dict]:
    data = await request("GET", "/api/v1/common/boxes")
    return data if isinstance(data, list) else []


def rial_to_toman(value) -> int:
    return int(math.ceil(float(value) / 10)) if value else 0


async def quote(
    *,
    from_city_id: int,
    to_city_id: int,
    collection_type: str,
    courier_code: str,
    service_type: str,
    package: dict,
    payment_type: str = "SENDER",
) -> dict:
    """قیمت یک سرویس. مبالغ خروجی به تومان‌اند (پستکس ریال می‌دهد)."""
    body = {
        "collection_type": collection_type,
        "from_city_code": from_city_id,
        "courier": {"courier_code": courier_code, "service_type": service_type},
        "value_added_service": {
            "request_label": False,
            "request_packaging": False,
            "request_sms_notification": False,
        },
        "parcels": [
            {
                "to_city_code": to_city_id,
                "payment_type": payment_type,
                "parcel_properties": {
                    "length": package["length"],
                    "width": package["width"],
                    "height": package["height"],
                    "total_weight": package["weight_grams"],
                    "total_value": package["value_irr"],
                    "total_value_currency": "IRR",
                    "box_type_id": package["box_type_id"],
                },
            }
        ],
    }
    data = await request("POST", "/api/v1/shipping/quotes", body)
    if not isinstance(data, dict) or "shipping_price" not in data:
        raise PostexError("پاسخ قیمت از پستکس قابل خواندن نبود")

    eta = None
    name = None
    try:
        svc = data["shipping_prices"][0]["service_price"][0]
        eta = svc.get("slaDays") or None
        name = (svc.get("serviceName") or "").strip() or None
    except (KeyError, IndexError, TypeError):
        pass

    shipping_irr = float(data.get("shipping_price") or 0) + float(data.get("shipping_price_vat") or 0)
    return {
        "shipping_toman": rial_to_toman(shipping_irr),
        "pickup_toman": rial_to_toman(data.get("pickup_price")),
        "eta": eta,
        "name": name,
    }
