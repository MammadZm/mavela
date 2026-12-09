import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.purchase_list import PurchaseList
from app.models.product import Product
from app.models.product_variant import ProductVariant
from app.models.user import User
from app.schemas.purchase_list import PurchaseListCreate, PurchaseListUpdate, PurchaseListRead
from app.deps import get_current_admin

router = APIRouter(prefix="/purchase-lists", tags=["purchase-lists"])


@router.get("/", response_model=list[PurchaseListRead])
async def list_purchase_lists(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """لیست همه سفارش‌های خرید تدارکات (فقط ادمین)."""
    result = await db.execute(select(PurchaseList))
    return result.scalars().all()


@router.post("/", response_model=PurchaseListRead, status_code=201)
async def create_purchase_list(
    payload: PurchaseListCreate,
    db: AsyncSession = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    """ثبت سفارش خرید جدید از تامین‌کننده برای یک محصول کم‌موجود یا تمام‌شده (فقط ادمین)."""
    result = await db.execute(select(Product).where(Product.id == payload.product_id))
    product = result.scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    variants_result = await db.execute(
        select(ProductVariant).where(ProductVariant.product_id == product.id)
    )
    all_variants = variants_result.scalars().all()
    variant = None
    if all_variants and payload.variant_id is None:
        raise HTTPException(status_code=400, detail="برای این محصول باید رنگ را انتخاب کنید")
    if payload.variant_id:
        variant_result = await db.execute(
            select(ProductVariant).where(
                ProductVariant.id == payload.variant_id,
                ProductVariant.product_id == product.id,
                ProductVariant.is_active.is_(True),
            )
        )
        variant = variant_result.scalar_one_or_none()
        if variant is None:
            raise HTTPException(status_code=400, detail="رنگ انتخاب‌شده برای این محصول معتبر نیست")

    purchase_data = payload.model_dump(exclude={"variant_id"})
    purchase = PurchaseList(
        **purchase_data,
        variant_id=variant.id if variant else None,
        variant_name_snapshot=variant.name if variant else None,
        variant_color_code_snapshot=variant.color_code if variant else None,
        variant_color_number_snapshot=variant.color_number if variant else None,
        created_by_admin_id=current_admin.id,
    )
    db.add(purchase)
    await db.commit()
    await db.refresh(purchase)
    return purchase


@router.put("/{purchase_id}", response_model=PurchaseListRead)
async def update_purchase_list(
    purchase_id: uuid.UUID,
    payload: PurchaseListUpdate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """ویرایش وضعیت یا جزئیات سفارش خرید؛ هنگام status=received موجودی محصول افزایش می‌یابد."""
    result = await db.execute(
        select(PurchaseList).where(PurchaseList.id == purchase_id).with_for_update()
    )
    purchase = result.scalar_one_or_none()
    if purchase is None:
        raise HTTPException(status_code=404, detail="سفارش خرید یافت نشد")

    data = payload.model_dump(exclude_unset=True)
    becoming_received = data.get("status") == "received" and purchase.status != "received"
    if purchase.status == "received" and data:
        raise HTTPException(status_code=400, detail="سفارش دریافت‌شده نهایی است و قابل ویرایش نیست")
    if purchase.status == "cancelled" and data:
        raise HTTPException(status_code=400, detail="سفارش لغوشده نهایی است و قابل ویرایش نیست")

    if becoming_received:
        product_result = await db.execute(
            select(Product).where(Product.id == purchase.product_id).with_for_update()
        )
        product = product_result.scalar_one_or_none()
        if product is None:
            raise HTTPException(status_code=404, detail="محصول سفارش خرید دیگر وجود ندارد")
        if purchase.variant_id is not None:
            variant_result = await db.execute(
                select(ProductVariant).where(
                    ProductVariant.id == purchase.variant_id,
                    ProductVariant.product_id == product.id,
                ).with_for_update()
            )
            variant = variant_result.scalar_one_or_none()
            if variant is None:
                raise HTTPException(status_code=409, detail="رنگ ثبت‌شده حذف شده است؛ موجودی به رنگ دیگری منتقل نمی‌شود")
            variant.stock_quantity += data.get("requested_quantity", purchase.requested_quantity)
        elif (
            purchase.variant_name_snapshot
            or purchase.variant_color_code_snapshot
            or purchase.variant_color_number_snapshot
        ):
            raise HTTPException(status_code=409, detail="رنگ این سفارش حذف شده است؛ دریافت آن متوقف شد")
        else:
            variants_result = await db.execute(
                select(ProductVariant.id).where(ProductVariant.product_id == product.id)
            )
            if variants_result.first():
                raise HTTPException(status_code=409, detail="این محصول اکنون رنگ‌بندی دارد؛ سفارش بدون رنگ قابل دریافت نیست")
            product.stock_quantity += data.get("requested_quantity", purchase.requested_quantity)

    for field, value in data.items():
        setattr(purchase, field, value)

    await db.commit()
    await db.refresh(purchase)
    return purchase
