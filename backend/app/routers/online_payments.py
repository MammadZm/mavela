import logging
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.enums import NotificationType, OrderStatus, UserRole
from app.database import get_db
from app.deps import get_current_user
from app.models.notification import Notification
from app.models.online_payment import OnlinePayment
from app.models.order import Order
from app.models.payment_gateway_setting import PaymentGatewaySetting
from app.models.user import User
from app.schemas.payment import OnlinePaymentInitRequest, OnlinePaymentInitResponse
from app.services import zibal
from app.services.inventory_reservation import finalize_inventory
from app.services.order_events import log_order_event

logger = logging.getLogger("mavela.zibal")
router = APIRouter(prefix="/payments/online", tags=["online-payments"])

MIN_DEADLINE_AFTER_START = timedelta(minutes=20)


async def _gateway_enabled(db: AsyncSession) -> bool:
    if not zibal.is_configured():
        return False
    row = (await db.execute(select(PaymentGatewaySetting).limit(1))).scalar_one_or_none()
    return row is None or row.is_active


def _redirect(order_id, outcome: str) -> RedirectResponse:
    base = settings.site_url
    url = f"{base}/orders/{order_id}?payment={outcome}" if order_id else f"{base}/account"
    return RedirectResponse(url, status_code=303)


@router.get("/available")
async def online_payment_available(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return {"enabled": await _gateway_enabled(db), "sandbox": zibal.is_sandbox()}


@router.post("/initiate", response_model=OnlinePaymentInitResponse)
async def initiate_online_payment(
    payload: OnlinePaymentInitRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not await _gateway_enabled(db):
        raise HTTPException(status_code=503, detail="پرداخت آنلاین در حال حاضر فعال نیست")

    result = await db.execute(
        select(Order)
        .where(
            Order.id == payload.order_id,
            Order.user_id == current_user.id,
            Order.is_cart == False,  # noqa: E712
        )
        .with_for_update()
    )
    order = result.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="سفارش یافت نشد")

    now = datetime.now(timezone.utc)
    if order.status != OrderStatus.AWAITING_PAYMENT or order.inventory_status != "reserved":
        raise HTTPException(status_code=409, detail="این سفارش در وضعیت قابل پرداخت نیست")
    if order.receipt_submitted_at is not None:
        raise HTTPException(status_code=409, detail="برای این سفارش رسید کارت‌به‌کارت ثبت شده و در انتظار بررسی است")
    if order.receipt_deadline_at is None or order.receipt_deadline_at <= now:
        raise HTTPException(status_code=409, detail="مهلت پرداخت این سفارش به پایان رسیده است")

    # تا برگشت از درگاه، worker سفارش را منقضی نکند
    minimum = now + MIN_DEADLINE_AFTER_START
    if order.receipt_deadline_at < minimum:
        order.receipt_deadline_at = minimum

    payable_toman = order.payable_amount
    amount_rial = int(round(payable_toman * 10))
    order_id = order.id
    mobile = order.recipient_phone
    await db.commit()  # قفل را قبل از تماس شبکه‌ای آزاد می‌کنیم

    try:
        track_id = await zibal.create_transaction(
            amount_rial=amount_rial,
            order_id=str(order_id),
            callback_url=settings.zibal_callback_url,
            description=f"سفارش {str(order_id)[:8]} - ماولا",
            mobile=mobile,
        )
    except zibal.ZibalError as exc:
        logger.warning("zibal request failed order=%s result=%s msg=%s", order_id, exc.result, exc.message)
        raise HTTPException(status_code=502, detail=exc.message)

    db.add(
        OnlinePayment(
            order_id=order_id,
            amount=payable_toman,
            gateway_name="zibal",
            authority=track_id,
        )
    )
    await db.commit()
    return OnlinePaymentInitResponse(payment_url=zibal.start_url(track_id), authority=track_id)


@router.get("/callback")
async def zibal_callback(
    trackId: str | None = Query(default=None, max_length=30),
    success: str | None = Query(default=None, max_length=5),
    db: AsyncSession = Depends(get_db),
):
    """
    بازگشت مرورگر از زیبال. این مسیر عمداً عمومی است؛ اعتبار پرداخت فقط از verify سمت سرور
    (و تطبیق trackId و مبلغ با رکورد خودمان) می‌آید، نه از پارامترهای URL.
    """
    if not trackId or not trackId.isdigit():
        return _redirect(None, "failed")

    ref = (
        await db.execute(
            select(OnlinePayment)
            .where(OnlinePayment.authority == trackId, OnlinePayment.gateway_name == "zibal")
            .limit(1)
        )
    ).scalar_one_or_none()
    if ref is None:
        logger.warning("callback with unknown trackId=%s", trackId)
        return _redirect(None, "failed")

    order_id = ref.order_id
    payment_id = ref.id
    expected_rial = int(round(float(ref.amount) * 10))
    if ref.is_paid:
        return _redirect(order_id, "ok")
    await db.rollback()  # تراکنش خواندن را قبل از تماس شبکه‌ای می‌بندیم

    if success != "1":
        return _redirect(order_id, "failed")

    try:
        data = await zibal.verify_transaction(trackId)
    except zibal.ZibalError as exc:
        logger.error("zibal verify error trackId=%s: %s", trackId, exc.message)
        return _redirect(order_id, "unverified")

    if data.get("result") not in (100, 201):
        logger.info("zibal verify not ok trackId=%s result=%s", trackId, data.get("result"))
        return _redirect(order_id, "failed")

    try:
        paid_rial = int(data.get("amount") or 0)
    except (TypeError, ValueError):
        paid_rial = 0
    if paid_rial != expected_rial:
        logger.error("zibal amount mismatch trackId=%s expected=%s got=%s", trackId, expected_rial, paid_rial)
        return _redirect(order_id, "unverified")

    ref_number = str(data.get("refNumber") or "")[:200]

    # ترتیب قفل: سفارش، سپس رکورد پرداخت (مثل بررسی رسید کارت‌به‌کارت)
    order = (
        await db.execute(select(Order).where(Order.id == order_id).with_for_update())
    ).scalar_one_or_none()
    pay = (
        await db.execute(select(OnlinePayment).where(OnlinePayment.id == payment_id).with_for_update())
    ).scalar_one()
    if pay.is_paid:
        return _redirect(order_id, "ok")
    if order is None:
        return _redirect(None, "failed")

    now = datetime.now(timezone.utc)
    pay.is_paid = True
    pay.ref_id = ref_number
    pay.paid_at = now

    settled = False
    if order.status == OrderStatus.AWAITING_PAYMENT and order.inventory_status == "reserved":
        try:
            previous = order.status.value
            await finalize_inventory(db, order)
            order.status = OrderStatus.PAID
            log_order_event(
                db, order, action="payment_approved", actor_role="system",
                from_status=previous, to_status=OrderStatus.PAID.value,
                note=f"پرداخت آنلاین زیبال، شماره مرجع {ref_number}",
            )
            settled = True
        except RuntimeError:
            logger.exception("finalize_inventory failed for order %s", order_id)

    if settled:
        db.add(
            Notification(
                user_id=order.user_id,
                title="پرداخت سفارش تأیید شد",
                message=f"پرداخت آنلاین سفارش شما با موفقیت انجام شد. شماره سفارش: {order.id}",
                notif_type=NotificationType.PAYMENT_UPDATE,
            )
        )
    else:
        # پول کسر شده ولی سفارش دیگر قابل تأیید خودکار نیست؛ نیازمند بررسی دستی مدیر
        admins = (
            await db.execute(
                select(User).where(User.role == UserRole.ADMIN, User.is_active.is_(True))
            )
        ).scalars().all()
        for admin in admins:
            db.add(
                Notification(
                    user_id=admin.id,
                    title="پرداخت آنلاین نیازمند بررسی دستی",
                    message=(
                        f"پرداخت آنلاین موفق (مرجع {ref_number}، مبلغ {expected_rial // 10} تومان) برای سفارش "
                        f"{order.id} ثبت شد ولی سفارش در وضعیت «{order.status.value}» است. "
                        "بازپرداخت یا تأیید دستی لازم است."
                    ),
                    notif_type=NotificationType.PAYMENT_UPDATE,
                )
            )
        db.add(
            Notification(
                user_id=order.user_id,
                title="پرداخت شما دریافت شد",
                message="پرداخت دریافت شد اما سفارش به‌صورت خودکار تأیید نشد. لطفاً با پشتیبانی تماس بگیرید.",
                notif_type=NotificationType.PAYMENT_UPDATE,
            )
        )

    await db.commit()
    return _redirect(order_id, "ok" if settled else "manual")
