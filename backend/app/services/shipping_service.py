import asyncio
import time
import uuid

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.order import Order
from app.models.product import Product
from app.models.shipping import PackagePreset, ShippingSetting
from app.services import postex

_CACHE: dict[tuple, tuple[float, list[dict]]] = {}
_CACHE_TTL = 600
_CACHE_MAX = 500


async def get_shipping_settings(db: AsyncSession) -> ShippingSetting:
    result = await db.execute(select(ShippingSetting).limit(1))
    row = result.scalar_one_or_none()
    if row is None:
        row = ShippingSetting(enabled_services=[])
        db.add(row)
        await db.flush()
    return row


async def resolve_preset(db: AsyncSession, cfg: ShippingSetting, preset_id: uuid.UUID | None = None) -> PackagePreset:
    preset = None
    wanted = preset_id or cfg.default_preset_id
    if wanted:
        preset = (await db.execute(select(PackagePreset).where(PackagePreset.id == wanted))).scalar_one_or_none()
    if preset is None or not preset.is_active:
        preset = (
            await db.execute(
                select(PackagePreset)
                .where(PackagePreset.is_active.is_(True))
                .order_by(PackagePreset.sort_order, PackagePreset.created_at)
                .limit(1)
            )
        ).scalar_one_or_none()
    if preset is None:
        raise HTTPException(status_code=409, detail="اندازه بسته در تنظیمات ارسال تعریف نشده است")
    return preset


async def package_for_cart(db: AsyncSession, cart: Order, cfg: ShippingSetting) -> dict:
    if not cart.items:
        raise HTTPException(status_code=400, detail="سبد خرید خالی است")
    product_ids = {item.product_id for item in cart.items}
    products = {
        p.id: p
        for p in (await db.execute(select(Product).where(Product.id.in_(product_ids)))).scalars().all()
    }
    preset = await resolve_preset(db, cfg)
    weight = preset.packaging_weight_grams
    value_toman = 0
    for item in cart.items:
        product = products.get(item.product_id)
        unit_weight = (product.weight_grams if product and product.weight_grams else cfg.default_weight_grams)
        weight += unit_weight * item.quantity
        value_toman += int(float(item.unit_price)) * item.quantity
    return build_package(preset, max(weight, 1), value_toman)


def build_package(preset: PackagePreset, weight_grams: int, value_toman: int) -> dict:
    return {
        "length": preset.length,
        "width": preset.width,
        "height": preset.height,
        "box_type_id": preset.box_type_id,
        "weight_grams": int(weight_grams),
        "value_irr": int(value_toman) * 10,
        "preset_id": str(preset.id),
        "preset_name": preset.name,
    }


def _clean_eta(value) -> str | None:
    text = str(value).strip() if value is not None else ""
    return text or None


def _cache_key(cfg: ShippingSetting, to_city_id: int, package: dict) -> tuple:
    services = tuple(sorted((s["courier_code"], s["service_type"]) for s in cfg.enabled_services))
    return (
        cfg.origin_city_id, cfg.collection_type, cfg.include_pickup_in_price, to_city_id, services,
        package["length"], package["width"], package["height"], package["box_type_id"],
        package["weight_grams"], package["value_irr"],
    )


async def quote_options(cfg: ShippingSetting, to_city_id: int, package: dict) -> list[dict]:
    """گزینه‌های ارسال (قیمت به تومان). سرویس‌هایی که برای این مسیر جواب ندهند حذف می‌شوند."""
    if not cfg.is_enabled:
        raise HTTPException(status_code=409, detail="ارسال در حال حاضر غیرفعال است")

    key = _cache_key(cfg, to_city_id, package)
    hit = _CACHE.get(key)
    if hit and time.time() - hit[0] < _CACHE_TTL:
        return hit[1]

    services = cfg.enabled_services or []
    results = await asyncio.gather(
        *[
            postex.quote(
                from_city_id=cfg.origin_city_id,
                to_city_id=to_city_id,
                collection_type=cfg.collection_type,
                courier_code=s["courier_code"],
                service_type=s["service_type"],
                package=package,
            )
            for s in services
        ],
        return_exceptions=True,
    )

    options: list[dict] = []
    errors: list[str] = []
    for svc, res in zip(services, results):
        if isinstance(res, postex.PostexError):
            errors.append(res.message)
            continue
        if isinstance(res, Exception):
            errors.append("خطای ناشناخته")
            continue
        price = res["shipping_toman"] + (res["pickup_toman"] if cfg.include_pickup_in_price else 0)
        options.append({
            "id": f'{svc["courier_code"]}:{svc["service_type"]}',
            "courier_code": svc["courier_code"],
            "service_type": svc["service_type"],
            "name": svc.get("label") or res["name"] or svc["service_type"],
            "price": price,
            "eta": _clean_eta(res["eta"]),
            "is_fallback": False,
        })

    if not options:
        if cfg.fallback_fee is not None:
            return [{
                "id": "FALLBACK:STANDARD", "courier_code": "FALLBACK", "service_type": "STANDARD",
                "name": "ارسال پستی", "price": cfg.fallback_fee, "eta": None, "is_fallback": True,
            }]
        detail = "محاسبه هزینه ارسال برای این مقصد ممکن نشد"
        if errors and not any("کلید" in e for e in errors):
            detail += " (سرویس‌های پستی امکان ارسال این مرسوله را ندارند)"
        raise HTTPException(status_code=502, detail=detail)

    options.sort(key=lambda o: o["price"])
    if len(_CACHE) >= _CACHE_MAX:
        _CACHE.clear()
    _CACHE[key] = (time.time(), options)
    return options
