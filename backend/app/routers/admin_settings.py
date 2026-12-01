import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import get_current_admin
from app.models.card_payment import CardPaymentDestination
from app.models.payment_gateway_setting import PaymentGatewaySetting
from app.schemas.payment import CardDestinationRead
from app.schemas.admin_settings import (
    CardDestinationUpdate, GatewaySettingsBase, GatewaySettingsRead, GatewaySettingsUpdate,
)

router = APIRouter(prefix="/payments", tags=["payment-settings"])


@router.get("/card/destinations/all", response_model=list[CardDestinationRead])
async def list_all_card_destinations(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """لیست همه کارت‌های مقصد، فعال و غیرفعال (فقط ادمین)."""
    result = await db.execute(
        select(CardPaymentDestination).order_by(CardPaymentDestination.created_at.desc())
    )
    return result.scalars().all()


@router.put("/card/destinations/{destination_id}", response_model=CardDestinationRead)
async def update_card_destination(
    destination_id: uuid.UUID,
    payload: CardDestinationUpdate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(
        select(CardPaymentDestination).where(CardPaymentDestination.id == destination_id)
    )
    destination = result.scalar_one_or_none()
    if destination is None:
        raise HTTPException(status_code=404, detail="کارت مقصد یافت نشد")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(destination, field, value)
    await db.commit()
    await db.refresh(destination)
    return destination


@router.delete("/card/destinations/{destination_id}", status_code=204)
async def delete_card_destination(
    destination_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(
        select(CardPaymentDestination).where(CardPaymentDestination.id == destination_id)
    )
    destination = result.scalar_one_or_none()
    if destination is None:
        raise HTTPException(status_code=404, detail="کارت مقصد یافت نشد")
    await db.delete(destination)
    await db.commit()


@router.get("/online/settings", response_model=GatewaySettingsRead)
async def get_gateway_settings(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(select(PaymentGatewaySetting).limit(1))
    row = result.scalar_one_or_none()
    return row if row else GatewaySettingsBase().model_dump()


@router.put("/online/settings", response_model=GatewaySettingsRead)
async def update_gateway_settings(
    payload: GatewaySettingsUpdate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(select(PaymentGatewaySetting).limit(1))
    row = result.scalar_one_or_none()
    if row is None:
        row = PaymentGatewaySetting()
        db.add(row)
    for field, value in payload.model_dump().items():
        setattr(row, field, value)
    await db.commit()
    await db.refresh(row)
    return row
