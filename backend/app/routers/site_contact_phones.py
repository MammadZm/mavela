import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import get_current_admin
from app.models.site_contact_phone import SiteContactPhone
from app.schemas.site_contact_phone import SiteContactPhoneCreate, SiteContactPhoneRead

router = APIRouter(tags=["site-contact-phones"])


@router.get("/site-contact-phones", response_model=list[SiteContactPhoneRead])
async def public_site_contact_phones(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(SiteContactPhone).order_by(SiteContactPhone.sort_order, SiteContactPhone.created_at)
    )
    return result.scalars().all()


@router.post(
    "/admin/site-contact-phones",
    response_model=SiteContactPhoneRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_site_contact_phone(
    payload: SiteContactPhoneCreate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    existing = await db.execute(
        select(SiteContactPhone.id).where(
            func.replace(func.replace(func.replace(SiteContactPhone.phone_number, " ", ""), "-", ""), "+", "")
            == payload.phone_number.replace(" ", "").replace("-", "").replace("+", "")
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="این شماره تلفن قبلاً ثبت شده است")
    max_order = await db.execute(select(func.coalesce(func.max(SiteContactPhone.sort_order), -1)))
    item = SiteContactPhone(
        label=payload.label,
        phone_number=payload.phone_number,
        sort_order=int(max_order.scalar_one()) + 1,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/admin/site-contact-phones/{phone_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_site_contact_phone(
    phone_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(select(SiteContactPhone).where(SiteContactPhone.id == phone_id))
    item = result.scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=404, detail="شماره تلفن پیدا نشد")
    await db.delete(item)
    await db.commit()
    return None
