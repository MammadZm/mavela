import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.deps import get_current_admin, get_current_user
from app.models.shipping import PackagePreset
from app.models.user import User
from app.schemas.shipping import (
    AdminQuoteRequest, CityRead, PresetCreate, PresetRead, PresetUpdate, QuoteRequest,
    QuoteResponse, ShippingSettingsRead, ShippingSettingsUpdate,
)
from app.services import postex
from app.services.cart_service import get_or_create_cart
from app.services.shipping_service import (
    build_package, get_shipping_settings, package_for_cart, quote_options, resolve_preset,
)

router = APIRouter(prefix="/shipping", tags=["shipping"])
admin_router = APIRouter(prefix="/admin/shipping", tags=["shipping-admin"])


def _postex_http(exc: postex.PostexError) -> HTTPException:
    return HTTPException(status_code=502, detail=exc.message)


# ---------------- مشتری ----------------
@router.get("/cities", response_model=list[CityRead])
async def search_destination_cities(
    keyword: str = Query(min_length=2, max_length=50),
    _: User = Depends(get_current_user),
):
    try:
        return await postex.search_cities(keyword.strip(), "to")
    except postex.PostexError as exc:
        raise _postex_http(exc)


@router.post("/quote", response_model=QuoteResponse)
async def quote_for_my_cart(
    payload: QuoteRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """هزینه ارسال سبد خرید فعال برای شهر مقصد."""
    cfg = await get_shipping_settings(db)
    cart = await get_or_create_cart(db, current_user.id)
    await db.refresh(cart, attribute_names=["items"])
    package = await package_for_cart(db, cart, cfg)
    await db.commit()
    options = await quote_options(cfg, payload.to_city_id, package)
    return {"options": options, "package": package}


# ---------------- ادمین ----------------
@admin_router.get("/settings", response_model=ShippingSettingsRead)
async def read_settings(db: AsyncSession = Depends(get_db), _: User = Depends(get_current_admin)):
    cfg = await get_shipping_settings(db)
    await db.commit()
    return cfg


@admin_router.put("/settings", response_model=ShippingSettingsRead)
async def update_settings(
    payload: ShippingSettingsUpdate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    cfg = await get_shipping_settings(db)
    data = payload.model_dump(exclude_unset=True)
    clear_preset = data.pop("clear_default_preset", False)
    clear_fee = data.pop("clear_fallback_fee", False)
    if "enabled_services" in data and data["enabled_services"] is not None:
        data["enabled_services"] = [s.model_dump() if hasattr(s, "model_dump") else s for s in payload.enabled_services]
    if "default_preset_id" in data and data["default_preset_id"] is not None:
        found = await db.execute(select(PackagePreset.id).where(PackagePreset.id == data["default_preset_id"]))
        if found.scalar_one_or_none() is None:
            raise HTTPException(status_code=404, detail="اندازه بسته یافت نشد")
    for field, value in data.items():
        if value is None and field not in ("default_preset_id", "fallback_fee"):
            continue
        setattr(cfg, field, value)
    if clear_preset:
        cfg.default_preset_id = None
    if clear_fee:
        cfg.fallback_fee = None
    await db.commit()
    await db.refresh(cfg)
    return cfg


@admin_router.get("/services")
async def postex_services(_: User = Depends(get_current_admin)):
    try:
        return await postex.list_services()
    except postex.PostexError as exc:
        raise _postex_http(exc)


@admin_router.get("/boxes")
async def postex_boxes(_: User = Depends(get_current_admin)):
    try:
        return await postex.list_boxes()
    except postex.PostexError as exc:
        raise _postex_http(exc)


@admin_router.get("/cities", response_model=list[CityRead])
async def search_cities_admin(
    keyword: str = Query(min_length=2, max_length=50),
    direction: str = Query(default="to", pattern="^(to|from)$"),
    _: User = Depends(get_current_admin),
):
    try:
        return await postex.search_cities(keyword.strip(), direction)
    except postex.PostexError as exc:
        raise _postex_http(exc)


@admin_router.get("/presets", response_model=list[PresetRead])
async def list_presets(db: AsyncSession = Depends(get_db), _: User = Depends(get_current_admin)):
    result = await db.execute(select(PackagePreset).order_by(PackagePreset.sort_order, PackagePreset.created_at))
    return result.scalars().all()


@admin_router.post("/presets", response_model=PresetRead, status_code=201)
async def create_preset(payload: PresetCreate, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_admin)):
    preset = PackagePreset(**payload.model_dump())
    db.add(preset)
    await db.commit()
    await db.refresh(preset)
    return preset


@admin_router.put("/presets/{preset_id}", response_model=PresetRead)
async def update_preset(
    preset_id: uuid.UUID, payload: PresetUpdate,
    db: AsyncSession = Depends(get_db), _: User = Depends(get_current_admin),
):
    preset = (await db.execute(select(PackagePreset).where(PackagePreset.id == preset_id))).scalar_one_or_none()
    if preset is None:
        raise HTTPException(status_code=404, detail="اندازه بسته یافت نشد")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(preset, field, value)
    await db.commit()
    await db.refresh(preset)
    return preset


@admin_router.delete("/presets/{preset_id}", status_code=204)
async def delete_preset(preset_id: uuid.UUID, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_admin)):
    preset = (await db.execute(select(PackagePreset).where(PackagePreset.id == preset_id))).scalar_one_or_none()
    if preset is None:
        raise HTTPException(status_code=404, detail="اندازه بسته یافت نشد")
    await db.delete(preset)
    await db.commit()


@admin_router.post("/test-quote", response_model=QuoteResponse)
async def admin_test_quote(
    payload: AdminQuoteRequest,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    """قیمت‌گیری دستی با وزن و اندازه دلخواه (برای تست و برای تنظیم دستی هر سفارش)."""
    cfg = await get_shipping_settings(db)
    preset = await resolve_preset(db, cfg, payload.preset_id)
    weight = (payload.weight_grams or cfg.default_weight_grams) + preset.packaging_weight_grams
    package = build_package(preset, weight, payload.value_toman if payload.value_toman is not None else 1_000_000)
    await db.commit()
    options = await quote_options(cfg, payload.to_city_id, package)
    return {"options": options, "package": package}
