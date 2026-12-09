import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.enums import NotificationType, OrderStatus
from app.database import get_db
from app.deps import get_current_admin
from app.models.card_payment import CardPayment
from app.models.notification import Notification
from app.models.order import Order
from app.models.order_event import OrderEvent
from app.models.order_item import OrderItem
from app.models.user import User
from app.schemas.admin_order import (
    AdminOrderDetail,
    AdminOrderEvent,
    AdminOrderItem,
    AdminOrderList,
    AdminOrderPayment,
    AdminOrderRow,
    OrderNoteUpdate,
    OrderStatusChange,
)
from app.services.inventory_reservation import release_inventory, restock_inventory
from app.services.order_events import log_order_event

router = APIRouter(prefix="/admin/orders", tags=["admin-orders"])

# سفارش‌هایی که ادمین دستی در آن‌ها پیش می‌رود. رسید در حال بررسی فقط از مسیر
# «بررسی رسید» تعیین تکلیف می‌شود تا موجودی دو بار دست‌کاری نشود.
_FLOW = {
    OrderStatus.PAID: [OrderStatus.PROCESSING, OrderStatus.CANCELLED],
    OrderStatus.PROCESSING: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
    OrderStatus.SHIPPED: [OrderStatus.DELIVERED],
}


def _allowed(order: Order) -> list[OrderStatus]:
    if order.status == OrderStatus.AWAITING_PAYMENT:
        return [OrderStatus.CANCELLED] if order.receipt_submitted_at is None else []
    return list(_FLOW.get(order.status, []))


def _like(term: str) -> str:
    safe = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{safe}%"


@router.get("/", response_model=AdminOrderList)
async def list_orders(
    status: OrderStatus | None = None,
    q: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=20, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    base = (
        select(Order)
        .join(User, User.id == Order.user_id)
        .where(Order.is_cart == False)  # noqa: E712
    )
    if status is not None:
        base = base.where(Order.status == status)

    term = (q or "").strip()
    if term:
        pattern = _like(term)
        base = base.where(
            or_(
                cast(Order.id, String).ilike(pattern, escape="\\"),
                Order.recipient_name.ilike(pattern, escape="\\"),
                Order.recipient_phone.ilike(pattern, escape="\\"),
                Order.tracking_code.ilike(pattern, escape="\\"),
                User.full_name.ilike(pattern, escape="\\"),
                User.phone_number.ilike(pattern, escape="\\"),
            )
        )

    total = (
        await db.execute(select(func.count()).select_from(base.subquery()))
    ).scalar_one()

    items_count = (
        select(func.coalesce(func.sum(OrderItem.quantity), 0))
        .where(OrderItem.order_id == Order.id)
        .correlate(Order)
        .scalar_subquery()
    )

    rows = await db.execute(
        base.add_columns(User.full_name, User.phone_number, items_count)
        .order_by(Order.created_at.desc())
        .limit(page_size)
        .offset((page - 1) * page_size)
    )

    items = [
        AdminOrderRow(
            id=order.id,
            status=order.status,
            created_at=order.created_at,
            customer_name=name,
            customer_phone=phone,
            recipient_name=order.recipient_name,
            shipping_city=order.shipping_city,
            payable_amount=order.payable_amount,
            items_count=int(count or 0),
            tracking_code=order.tracking_code,
            receipt_pending=(
                order.status == OrderStatus.AWAITING_PAYMENT
                and order.receipt_submitted_at is not None
            ),
        )
        for order, name, phone, count in rows.all()
    ]

    counts_result = await db.execute(
        select(Order.status, func.count())
        .where(Order.is_cart == False)  # noqa: E712
        .group_by(Order.status)
    )
    status_counts = {s.value: 0 for s in OrderStatus if s != OrderStatus.PENDING}
    for st, n in counts_result.all():
        status_counts[st.value] = n

    return AdminOrderList(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        status_counts=status_counts,
    )


async def _build_detail(db: AsyncSession, order_id: uuid.UUID) -> AdminOrderDetail:
    result = await db.execute(
        select(Order)
        .options(
            selectinload(Order.items).selectinload(OrderItem.product),
            selectinload(Order.user),
            selectinload(Order.discount_code),
            selectinload(Order.card_payments),
        )
        .where(Order.id == order_id, Order.is_cart == False)  # noqa: E712
        .execution_options(populate_existing=True)
    )
    order = result.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="سفارش یافت نشد")

    events_result = await db.execute(
        select(OrderEvent)
        .where(OrderEvent.order_id == order.id)
        .order_by(OrderEvent.created_at, OrderEvent.id)
    )
    events = [AdminOrderEvent.model_validate(e) for e in events_result.scalars().all()]

    payments = [
        AdminOrderPayment(
            id=p.id,
            status=p.status,
            amount=float(p.amount),
            tracking_code=p.tracking_code,
            source_card_last4=p.source_card_last4,
            destination_card_number=p.destination_card_number,
            receipt_image_url=p.receipt_image_url,
            created_at=p.created_at,
            reviewed_at=p.reviewed_at,
        )
        for p in sorted(order.card_payments, key=lambda x: x.created_at)
    ]

    user = order.user
    return AdminOrderDetail(
        id=order.id,
        status=order.status,
        created_at=order.created_at,
        customer_id=order.user_id,
        customer_name=user.full_name if user else None,
        customer_phone=user.phone_number if user else None,
        customer_email=user.email if user else None,
        items=[AdminOrderItem.model_validate(i) for i in order.items],
        total_amount=float(order.total_amount),
        discount_amount=float(order.discount_amount),
        discount_code=order.discount_code.code if order.discount_code else None,
        shipping_cost=float(order.shipping_cost),
        payable_amount=order.payable_amount,
        recipient_name=order.recipient_name,
        recipient_phone=order.recipient_phone,
        shipping_province=order.shipping_province,
        shipping_city=order.shipping_city,
        shipping_address=order.shipping_address,
        shipping_postal_code=order.shipping_postal_code,
        shipping_courier_code=order.shipping_courier_code,
        shipping_service_name=order.shipping_service_name,
        shipping_eta=order.shipping_eta,
        shipping_collection_type=order.shipping_collection_type,
        shipping_package=order.shipping_package,
        tracking_code=order.tracking_code,
        shipped_at=order.shipped_at,
        delivered_at=order.delivered_at,
        cancelled_at=order.cancelled_at,
        cancel_reason=order.cancel_reason,
        admin_note=order.admin_note,
        inventory_status=order.inventory_status,
        payments=payments,
        events=events,
        allowed_transitions=_allowed(order),
    )


@router.get("/{order_id}", response_model=AdminOrderDetail)
async def get_order(
    order_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    return await _build_detail(db, order_id)


_MESSAGES = {
    OrderStatus.PROCESSING: ("سفارش در حال آماده‌سازی است", "سفارش شما در حال آماده‌سازی برای ارسال است."),
    OrderStatus.DELIVERED: ("سفارش تحویل داده شد", "سفارش شما به‌عنوان تحویل‌شده ثبت شد. از خرید شما سپاسگزاریم."),
}


@router.post("/{order_id}/status", response_model=AdminOrderDetail)
async def change_order_status(
    order_id: uuid.UUID,
    payload: OrderStatusChange,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    result = await db.execute(
        select(Order)
        .where(Order.id == order_id, Order.is_cart == False)  # noqa: E712
        .with_for_update()
    )
    order = result.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="سفارش یافت نشد")

    target = payload.status
    if target not in _allowed(order):
        raise HTTPException(
            status_code=409,
            detail="تغییر به این وضعیت از وضعیت فعلی سفارش مجاز نیست",
        )

    now = datetime.now(timezone.utc)
    previous = order.status.value
    note = None

    if target == OrderStatus.CANCELLED:
        if not payload.reason or len(payload.reason) < 3:
            raise HTTPException(status_code=400, detail="دلیل لغو سفارش را بنویسید")
        try:
            if order.inventory_status == "reserved":
                await release_inventory(db, order)
            else:
                await restock_inventory(db, order)
        except RuntimeError:
            raise HTTPException(
                status_code=409,
                detail="وضعیت موجودی این سفارش با لغو سازگار نیست؛ لطفاً بررسی دستی کنید",
            )
        order.cancelled_at = now
        order.cancel_reason = payload.reason
        note = payload.reason
        title = "سفارش لغو شد"
        message = (
            f"سفارش شما لغو شد. دلیل: {payload.reason}. "
            "اگر مبلغی پرداخت کرده‌اید، با پشتیبانی فروشگاه هماهنگ شود."
        )

    elif target == OrderStatus.SHIPPED:
        code = payload.tracking_code or order.tracking_code
        if not code:
            raise HTTPException(status_code=400, detail="برای ارسال‌شده، کد رهگیری مرسوله لازم است")
        order.tracking_code = code
        order.shipped_at = now
        note = f"کد رهگیری: {code}"
        title = "سفارش ارسال شد"
        message = f"سفارش شما ارسال شد. کد رهگیری مرسوله: {code}"

    elif target == OrderStatus.DELIVERED:
        order.delivered_at = now
        title, message = _MESSAGES[target]

    else:  # PROCESSING
        title, message = _MESSAGES[target]

    order.status = target

    log_order_event(
        db, order, action="status_changed", actor_id=admin.id, actor_role="admin",
        from_status=previous, to_status=target.value, note=note,
    )
    db.add(
        Notification(
            user_id=order.user_id,
            title=title,
            message=message,
            notif_type=NotificationType.ORDER_UPDATE,
        )
    )

    await db.commit()
    return await _build_detail(db, order_id)


@router.patch("/{order_id}/note", response_model=AdminOrderDetail)
async def update_order_note(
    order_id: uuid.UUID,
    payload: OrderNoteUpdate,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    result = await db.execute(
        select(Order)
        .where(Order.id == order_id, Order.is_cart == False)  # noqa: E712
        .with_for_update()
    )
    order = result.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="سفارش یافت نشد")

    order.admin_note = payload.admin_note
    log_order_event(
        db, order, action="note_updated", actor_id=admin.id, actor_role="admin",
        from_status=order.status.value, to_status=order.status.value,
    )
    await db.commit()
    return await _build_detail(db, order_id)
