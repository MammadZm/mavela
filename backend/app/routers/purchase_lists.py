import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.purchase_list import PurchaseList
from app.models.product import Product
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
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    purchase = PurchaseList(**payload.model_dump(), created_by_admin_id=current_admin.id)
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
    result = await db.execute(select(PurchaseList).where(PurchaseList.id == purchase_id))
    purchase = result.scalar_one_or_none()
    if purchase is None:
        raise HTTPException(status_code=404, detail="سفارش خرید یافت نشد")

    data = payload.model_dump(exclude_unset=True)
    becoming_received = data.get("status") == "received" and purchase.status != "received"

    for field, value in data.items():
        setattr(purchase, field, value)

    if becoming_received:
        product_result = await db.execute(select(Product).where(Product.id == purchase.product_id))
        product = product_result.scalar_one_or_none()
        if product:
            product.stock_quantity += purchase.requested_quantity

    await db.commit()
    await db.refresh(purchase)
    return purchase
