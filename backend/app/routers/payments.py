import re
import time
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.card_payment import CardPayment, CardPaymentDestination
from app.models.order import Order
from app.models.notification import Notification
from app.models.user import User
from app.core.enums import NotificationType, OrderStatus, PaymentStatus, UserRole
from app.schemas.payment import (
    CardDestinationCreate,
    CardDestinationRead,
    CardPaymentSubmit,
    CardPaymentReview,
    CardPaymentRead,
    OnlinePaymentInitRequest,
    OnlinePaymentInitResponse,
    OnlinePaymentVerifyRequest,
    ReceiptUploadResponse,
)
from app.deps import get_current_user, get_current_admin
from app.services.inventory_reservation import (
    finalize_inventory,
    release_inventory,
)
from app.services.order_events import log_order_event
from app.services.order_payment import (
    RECEIPT_MEDIA_DIR,
    RECEIPT_URL_PREFIX,
    pick_card_destination,
)
from app.services.receipt_image import (
    MAX_RECEIPT_BYTES,
    ReceiptImageError,
    process_receipt_image,
)

# فایل رسید: <۳۲ نویسه شناسه‌ی کاربر>_<۳۲ نویسه تصادفی>.webp
_RECEIPT_NAME_RE = re.compile(r"^([0-9a-f]{32})_[0-9a-f]{32}\.webp$")
_MAX_RECEIPT_UPLOADS_PER_DAY = 10

router = APIRouter(prefix="/payments", tags=["payments"])


@router.post("/card/destinations", response_model=CardDestinationRead, status_code=201)
async def set_card_destination(
    payload: CardDestinationCreate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    destination = CardPaymentDestination(**payload.model_dump())
    db.add(destination)
    await db.commit()
    await db.refresh(destination)
    return destination


@router.get("/card/destinations", response_model=list[CardDestinationRead])
async def list_card_destinations(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(
        select(CardPaymentDestination).where(
            CardPaymentDestination.is_active == True  # noqa: E712
        )
    )
    return result.scalars().all()


@router.post("/card/receipt-upload", response_model=ReceiptUploadResponse, status_code=201)
async def upload_card_receipt(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    """آپلود تصویر رسید توسط مشتری؛ نتیجه در /payments/card/submit استفاده می‌شود."""
    RECEIPT_MEDIA_DIR.mkdir(parents=True, exist_ok=True)

    prefix = current_user.id.hex
    day_ago = time.time() - 86400
    recent = sum(
        1
        for path in RECEIPT_MEDIA_DIR.glob(f"{prefix}_*.webp")
        if path.stat().st_mtime >= day_ago
    )
    if recent >= _MAX_RECEIPT_UPLOADS_PER_DAY:
        raise HTTPException(
            status_code=429,
            detail="تعداد آپلود رسید در ۲۴ ساعت گذشته زیاد بوده است؛ بعداً تلاش کنید",
        )

    raw = await file.read(MAX_RECEIPT_BYTES + 1)
    try:
        image_bytes = process_receipt_image(raw)
    except ReceiptImageError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    filename = f"{prefix}_{uuid.uuid4().hex}.webp"
    (RECEIPT_MEDIA_DIR / filename).write_bytes(image_bytes)
    return ReceiptUploadResponse(receipt_image_url=f"{RECEIPT_URL_PREFIX}{filename}")


@router.get("/card/receipts/{filename}")
async def get_card_receipt(
    filename: str,
    current_user: User = Depends(get_current_user),
):
    """
    نمایش تصویر رسید فقط برای مالک آن یا ادمین.
    تصویر دیگر مستقیم از /media سرو نمی‌شود (nginx آن مسیر را می‌بندد).
    """
    match = _RECEIPT_NAME_RE.match(filename)
    if match is None:
        raise HTTPException(status_code=404, detail="تصویر یافت نشد")

    is_admin = current_user.role == UserRole.ADMIN
    if not is_admin and match.group(1) != current_user.id.hex:
        # وجود فایل برای دیگران فاش نمی‌شود
        raise HTTPException(status_code=404, detail="تصویر یافت نشد")

    path = RECEIPT_MEDIA_DIR / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="تصویر یافت نشد")

    return FileResponse(
        path,
        media_type="image/webp",
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": "inline",
        },
    )


@router.post("/card/submit", response_model=CardPaymentRead, status_code=201)
async def submit_card_payment(
    payload: CardPaymentSubmit,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Order)
        .where(
            Order.id == payload.order_id,
            Order.user_id == current_user.id,
        )
        .with_for_update()
    )
    order = result.scalar_one_or_none()

    if order is None:
        raise HTTPException(status_code=404, detail="سفارش یافت نشد")

    now = datetime.now(timezone.utc)

    if (
        order.status != OrderStatus.AWAITING_PAYMENT
        or order.inventory_status != "reserved"
        or order.inventory_finalized_at is not None
        or order.inventory_released_at is not None
    ):
        raise HTTPException(
            status_code=409,
            detail="این سفارش در وضعیت مجاز برای ثبت رسید پرداخت نیست",
        )

    if order.receipt_submitted_at is not None:
        raise HTTPException(
            status_code=409,
            detail="رسید این سفارش قبلاً ثبت شده و در انتظار بررسی است",
        )

    if order.receipt_deadline_at is None or order.receipt_deadline_at <= now:
        raise HTTPException(
            status_code=409,
            detail="مهلت ثبت رسید این سفارش به پایان رسیده است؛ لطفاً سفارش جدیدی ثبت کنید",
        )

    # فقط تصویری که خودِ همین کاربر از طریق آپلود رسید فرستاده پذیرفته می‌شود
    url = payload.receipt_image_url
    name = url[len(RECEIPT_URL_PREFIX):] if url.startswith(RECEIPT_URL_PREFIX) else ""
    name_match = _RECEIPT_NAME_RE.match(name)
    if (
        name_match is None
        or name_match.group(1) != current_user.id.hex
        or not (RECEIPT_MEDIA_DIR / name).is_file()
    ):
        raise HTTPException(
            status_code=400,
            detail="تصویر رسید معتبر نیست؛ ابتدا تصویر رسید را بارگذاری کنید",
        )

    existing_result = await db.execute(
        select(CardPayment.id)
        .where(CardPayment.order_id == order.id)
        .limit(1)
    )
    if existing_result.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=409,
            detail="برای این سفارش قبلاً رسید پرداخت ثبت شده است",
        )

    destination = await pick_card_destination(db)

    payment = CardPayment(
        order_id=order.id,
        # مبلغ واریزی = کالاها پس از تخفیف + هزینه ارسال
        amount=order.payable_amount,
        destination_card_number=destination.card_number if destination else None,
        source_card_last4=payload.source_card_last4,
        tracking_code=payload.tracking_code,
        receipt_image_url=payload.receipt_image_url,
    )
    db.add(payment)

    order.receipt_submitted_at = now
    order.receipt_deadline_at = None
    order.last_admin_reminder_at = now

    log_order_event(
        db,
        order,
        action="receipt_submitted",
        actor_id=current_user.id,
        actor_role="customer",
        from_status=order.status.value,
        to_status=order.status.value,
    )

    await db.commit()
    await db.refresh(payment)
    return payment


@router.get("/card/pending", response_model=list[CardPaymentRead])
async def list_pending_card_payments(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(
        select(CardPayment).where(
            CardPayment.status == PaymentStatus.PENDING_REVIEW
        )
    )
    return result.scalars().all()


@router.post("/card/{payment_id}/review", response_model=CardPaymentRead)
async def review_card_payment(
    payment_id: uuid.UUID,
    payload: CardPaymentReview,
    db: AsyncSession = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    # ترتیب قفل‌گذاری: ابتدا سفارش، سپس رسید.
    payment_ref_result = await db.execute(
        select(CardPayment.order_id).where(CardPayment.id == payment_id)
    )
    order_id = payment_ref_result.scalar_one_or_none()

    if order_id is None:
        raise HTTPException(status_code=404, detail="رسید پرداخت یافت نشد")

    order_result = await db.execute(
        select(Order).where(Order.id == order_id).with_for_update()
    )
    order = order_result.scalar_one_or_none()

    if order is None:
        raise HTTPException(status_code=404, detail="سفارش مربوط به رسید یافت نشد")

    payment_result = await db.execute(
        select(CardPayment)
        .where(CardPayment.id == payment_id)
        .with_for_update()
    )
    payment = payment_result.scalar_one_or_none()

    if payment is None:
        raise HTTPException(status_code=404, detail="رسید پرداخت یافت نشد")

    if payment.order_id != order.id:
        raise HTTPException(status_code=409, detail="ارتباط رسید و سفارش تغییر کرده است")

    if payment.status != PaymentStatus.PENDING_REVIEW:
        raise HTTPException(
            status_code=409,
            detail="این رسید قبلاً بررسی شده است و امکان بررسی مجدد ندارد",
        )

    if order.status != OrderStatus.AWAITING_PAYMENT:
        raise HTTPException(
            status_code=409,
            detail="وضعیت سفارش برای بررسی این رسید معتبر نیست",
        )

    if order.inventory_status != "reserved":
        raise HTTPException(
            status_code=409,
            detail="رزرو موجودی این سفارش فعال نیست؛ بررسی پرداخت متوقف شد",
        )

    now = datetime.now(timezone.utc)

    previous_status = order.status.value

    if payload.approve:
        await finalize_inventory(db, order)
        order.status = OrderStatus.PAID
        payment.status = PaymentStatus.APPROVED
        log_order_event(
            db, order, action="payment_approved", actor_id=current_admin.id,
            actor_role="admin", from_status=previous_status, to_status=OrderStatus.PAID.value,
        )

        notification_title = "پرداخت سفارش تأیید شد"
        notification_message = (
            f"پرداخت سفارش شما با موفقیت تأیید شد. شماره سفارش: {order.id}"
        )
    else:
        await release_inventory(db, order)
        order.status = OrderStatus.CANCELLED
        order.cancelled_at = now
        order.cancel_reason = "رسید پرداخت تأیید نشد"
        payment.status = PaymentStatus.REJECTED
        log_order_event(
            db, order, action="payment_rejected", actor_id=current_admin.id,
            actor_role="admin", from_status=previous_status, to_status=OrderStatus.CANCELLED.value,
            note=order.cancel_reason,
        )

        notification_title = "رسید پرداخت تأیید نشد"
        notification_message = (
            "رسید پرداخت سفارش شما تأیید نشد و سفارش لغو شد. "
            "برای خرید، لطفاً سفارش جدیدی از ابتدا ثبت کنید."
        )

    payment.reviewed_by_admin_id = current_admin.id
    payment.reviewed_at = now

    db.add(
        Notification(
            user_id=order.user_id,
            title=notification_title,
            message=notification_message,
            notif_type=NotificationType.PAYMENT_UPDATE,
        )
    )

    await db.commit()
    await db.refresh(payment)
    return payment
