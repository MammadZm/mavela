import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.discount_code import DiscountCode
from app.schemas.discount_code import DiscountCodeCreate, DiscountCodeUpdate, DiscountCodeRead
from app.deps import get_current_admin

router = APIRouter(prefix="/discount-codes", tags=["discount-codes"])


@router.get("/", response_model=list[DiscountCodeRead])
async def list_discount_codes(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """لیست همه کدهای تخفیف (فقط ادمین)."""
    result = await db.execute(select(DiscountCode))
    return result.scalars().all()


@router.post("/", response_model=DiscountCodeRead, status_code=201)
async def create_discount_code(
    payload: DiscountCodeCreate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """ساخت کد تخفیف جدید، درصدی یا مبلغ ثابت، با حداقل خرید و تاریخ انقضای اختیاری (فقط ادمین)."""
    result = await db.execute(select(DiscountCode).where(DiscountCode.code == payload.code))
    if result.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="این کد تخفیف قبلاً ثبت شده است")

    discount = DiscountCode(**payload.model_dump())
    db.add(discount)
    await db.commit()
    await db.refresh(discount)
    return discount


@router.put("/{discount_id}", response_model=DiscountCodeRead)
async def update_discount_code(
    discount_id: uuid.UUID,
    payload: DiscountCodeUpdate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """فعال/غیرفعال‌کردن یا ویرایش محدودیت‌های کد تخفیف (فقط ادمین)."""
    result = await db.execute(
        select(DiscountCode)
        .where(DiscountCode.id == discount_id)
        .with_for_update()
    )
    discount = result.scalar_one_or_none()
    if discount is None:
        raise HTTPException(status_code=404, detail="کد تخفیف یافت نشد")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(discount, field, value)

    await db.commit()
    await db.refresh(discount)
    return discount


@router.delete("/{discount_id}", status_code=204)
async def delete_discount_code(
    discount_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """حذف کد تخفیف (فقط ادمین)."""
    result = await db.execute(
        select(DiscountCode)
        .where(DiscountCode.id == discount_id)
        .with_for_update()
    )
    discount = result.scalar_one_or_none()
    if discount is None:
        raise HTTPException(status_code=404, detail="کد تخفیف یافت نشد")

    await db.delete(discount)
    await db.commit()
