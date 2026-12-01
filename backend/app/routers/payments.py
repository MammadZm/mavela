import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.card_payment import CardPayment, CardPaymentDestination
from app.models.online_payment import OnlinePayment
from app.models.order import Order
from app.models.user import User
from app.core.enums import PaymentStatus, OrderStatus
from app.schemas.payment import (
    CardDestinationCreate, CardDestinationRead,
    CardPaymentSubmit, CardPaymentReview, CardPaymentRead,
    OnlinePaymentInitRequest, OnlinePaymentInitResponse, OnlinePaymentVerifyRequest,
)
from app.deps import get_current_user, get_current_admin
from app.services.payment_gateway import get_payment_gateway

router = APIRouter(prefix="/payments", tags=["payments"])


# ---------- کارت‌به‌کارت ----------

@router.post("/card/destinations", response_model=CardDestinationRead, status_code=201)
async def set_card_destination(
    payload: CardDestinationCreate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """ثبت شماره کارت مقصد برای دریافت پرداخت کارت‌به‌کارت (فقط ادمین)."""
    destination = CardPaymentDestination(**payload.model_dump())
    db.add(destination)
    await db.commit()
    await db.refresh(destination)
    return destination


# عمداً عمومی است: مشتری باید شماره کارت مقصد را پیش از ثبت رسید ببیند.
# فقط کارت‌های فعال و فقط فیلدهای CardDestinationRead برمی‌گردند. احراز هویت اضافه نکنید.
@router.get("/card/destinations", response_model=list[CardDestinationRead])
async def list_card_destinations(db: AsyncSession = Depends(get_db)):
    """لیست کارت‌های مقصد فعال برای نمایش به کاربر هنگام پرداخت (عمومی، عمدی)."""
    result = await db.execute(select(CardPaymentDestination).where(CardPaymentDestination.is_active == True))  # noqa: E712
    return result.scalars().all()


@router.post("/card/submit", response_model=CardPaymentRead, status_code=201)
async def submit_card_payment(
    payload: CardPaymentSubmit,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """ثبت رسید پرداخت کارت‌به‌کارت توسط کاربر برای یک سفارش."""
    result = await db.execute(select(Order).where(Order.id == payload.order_id, Order.user_id == current_user.id))
    order = result.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="سفارش یافت نشد")

    payment = CardPayment(
        order_id=order.id,
        amount=order.total_amount,
        source_card_last4=payload.source_card_last4,
        tracking_code=payload.tracking_code,
        receipt_image_url=payload.receipt_image_url,
    )
    db.add(payment)
    await db.commit()
    await db.refresh(payment)
    return payment


@router.get("/card/pending", response_model=list[CardPaymentRead])
async def list_pending_card_payments(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """لیست پرداخت‌های کارت‌به‌کارت در انتظار بررسی (فقط ادمین)."""
    result = await db.execute(select(CardPayment).where(CardPayment.status == PaymentStatus.PENDING_REVIEW))
    return result.scalars().all()


@router.post("/card/{payment_id}/review", response_model=CardPaymentRead)
async def review_card_payment(
    payment_id: uuid.UUID,
    payload: CardPaymentReview,
    db: AsyncSession = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    """تایید یا رد دستی رسید پرداخت کارت‌به‌کارت توسط ادمین؛ در صورت تایید وضعیت سفارش paid می‌شود."""
    result = await db.execute(select(CardPayment).where(CardPayment.id == payment_id))
    payment = result.scalar_one_or_none()
    if payment is None:
        raise HTTPException(status_code=404, detail="رسید پرداخت یافت نشد")

    payment.status = PaymentStatus.APPROVED if payload.approve else PaymentStatus.REJECTED
    payment.reviewed_by_admin_id = current_admin.id
    payment.reviewed_at = datetime.now(timezone.utc)

    if payload.approve:
        order_result = await db.execute(select(Order).where(Order.id == payment.order_id))
        order = order_result.scalar_one_or_none()
        if order:
            order.status = OrderStatus.PAID

    await db.commit()
    await db.refresh(payment)
    return payment


# ---------- درگاه آنلاین ----------

@router.post("/online/initiate", response_model=OnlinePaymentInitResponse)
async def initiate_online_payment(
    payload: OnlinePaymentInitRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """شروع پرداخت آنلاین برای یک سفارش از طریق درگاه (لایه abstract، قابل تعویض)."""
    result = await db.execute(select(Order).where(Order.id == payload.order_id, Order.user_id == current_user.id))
    order = result.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="سفارش یافت نشد")

    gateway = get_payment_gateway()  # در production فعلاً 503
    gateway_result = await gateway.initiate_payment(order.id, float(order.total_amount))

    online_payment = OnlinePayment(
        order_id=order.id,
        amount=order.total_amount,
        gateway_name="sandbox",
        authority=gateway_result["authority"],
    )
    db.add(online_payment)
    await db.commit()
    return OnlinePaymentInitResponse(**gateway_result)


@router.post("/online/verify")
async def verify_online_payment(
    payload: OnlinePaymentVerifyRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """تایید تراکنش آنلاین پس از بازگشت کاربر از درگاه؛ فقط مالک سفارش.

    در production تا اتصال درگاه واقعی، get_payment_gateway خطای 503 می‌دهد.
    """
    gateway = get_payment_gateway()

    result = await db.execute(
        select(OnlinePayment)
        .join(Order, Order.id == OnlinePayment.order_id)
        .where(OnlinePayment.authority == payload.authority, Order.user_id == current_user.id)
        .order_by(OnlinePayment.created_at.desc())
    )
    payment = result.scalars().first()
    if payment is None:
        raise HTTPException(status_code=404, detail="تراکنش یافت نشد")

    # تکرار درخواست روی تراکنش پرداخت‌شده، چیزی را دوباره تغییر نمی‌دهد
    if payment.is_paid:
        return {"status": "success", "ref_id": payment.ref_id}

    verify_result = await gateway.verify_payment(payload.authority)

    if verify_result["is_paid"]:
        payment.is_paid = True
        payment.ref_id = verify_result["ref_id"]
        payment.paid_at = datetime.now(timezone.utc)

        order_result = await db.execute(select(Order).where(Order.id == payment.order_id))
        order = order_result.scalar_one_or_none()
        if order:
            order.status = OrderStatus.PAID

        await db.commit()
        return {"status": "success", "ref_id": verify_result["ref_id"]}

    await db.commit()
    raise HTTPException(status_code=400, detail="پرداخت تایید نشد")
