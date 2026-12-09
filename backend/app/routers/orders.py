import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.deps import get_current_user
from app.core.enums import OrderStatus
from app.models.card_payment import CardPayment
from app.models.order import Order
from app.models.order_item import OrderItem
from app.models.user import User
from app.schemas.cart import CartItemRead
from app.schemas.order import OrderDetail, OrderSummary
from app.services.inventory_reservation import release_inventory
from app.services.order_events import log_order_event
from app.services.order_payment import pick_card_destination, receipt_window

router = APIRouter(prefix="/orders", tags=["orders"])


@router.get("/", response_model=list[OrderSummary])
async def list_my_orders(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """سفارش‌های ثبت‌شده‌ی کاربر (سبد خرید جاری جزو سفارش‌ها نیست)."""
    result = await db.execute(
        select(Order, func.coalesce(func.sum(OrderItem.quantity), 0))
        .outerjoin(OrderItem, OrderItem.order_id == Order.id)
        .where(Order.user_id == current_user.id, Order.is_cart == False)  # noqa: E712
        .group_by(Order.id)
        .order_by(Order.created_at.desc())
        .limit(100)
    )
    return [
        OrderSummary(
            id=order.id,
            status=order.status,
            created_at=order.created_at,
            payable_amount=order.payable_amount,
            receipt_deadline_at=order.receipt_deadline_at,
            receipt_submitted_at=order.receipt_submitted_at,
            items_count=int(count or 0),
        )
        for order, count in result.all()
    ]


@router.get("/{order_id}", response_model=OrderDetail)
async def get_my_order(
    order_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """جزئیات یک سفارش برای صفحه‌ی پرداخت و پیگیری؛ فقط مالک سفارش."""
    result = await db.execute(
        select(Order)
        .options(selectinload(Order.items).selectinload(OrderItem.product))
        .where(
            Order.id == order_id,
            Order.user_id == current_user.id,
            Order.is_cart == False,  # noqa: E712
        )
    )
    order = result.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="سفارش یافت نشد")

    payment_result = await db.execute(
        select(CardPayment)
        .where(CardPayment.order_id == order.id)
        .order_by(CardPayment.created_at.desc())
        .limit(1)
    )
    payment = payment_result.scalar_one_or_none()

    # کارت مقصد فقط تا وقتی سفارش منتظر پرداخت است لازم است
    destination = None
    if order.receipt_submitted_at is None and order.receipt_deadline_at is not None:
        destination = await pick_card_destination(db)

    return OrderDetail(
        id=order.id,
        status=order.status,
        created_at=order.created_at,
        items=[CartItemRead.model_validate(item) for item in order.items],
        total_amount=float(order.total_amount),
        discount_amount=float(order.discount_amount),
        shipping_cost=float(order.shipping_cost),
        payable_amount=order.payable_amount,
        recipient_name=order.recipient_name,
        recipient_phone=order.recipient_phone,
        shipping_province=order.shipping_province,
        shipping_city=order.shipping_city,
        shipping_address=order.shipping_address,
        shipping_postal_code=order.shipping_postal_code,
        shipping_service_name=order.shipping_service_name,
        shipping_eta=order.shipping_eta,
        receipt_deadline_at=order.receipt_deadline_at,
        receipt_submitted_at=order.receipt_submitted_at,
        tracking_code=order.tracking_code,
        shipped_at=order.shipped_at,
        delivered_at=order.delivered_at,
        cancelled_at=order.cancelled_at,
        cancel_reason=order.cancel_reason,
        receipt_window_seconds=int(receipt_window().total_seconds()),
        server_time=datetime.now(timezone.utc),
        payment=(
            {
                "status": payment.status,
                "amount": float(payment.amount),
                "tracking_code": payment.tracking_code,
                "created_at": payment.created_at,
            }
            if payment
            else None
        ),
        destination=(
            {
                "card_number": destination.card_number,
                "owner_name": destination.owner_name,
                "bank_name": destination.bank_name,
            }
            if destination
            else None
        ),
    )


@router.post("/{order_id}/cancel", response_model=OrderDetail)
async def cancel_my_order(
    order_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    انصراف مشتری، فقط قبل از ارسال رسید. موجودی رزروشده آزاد می‌شود
    و یک‌بار استفاده‌ی کد تخفیف برمی‌گردد. بعد از ارسال رسید، تعیین تکلیف با مدیر است.
    """
    result = await db.execute(
        select(Order)
        .where(
            Order.id == order_id,
            Order.user_id == current_user.id,
            Order.is_cart == False,  # noqa: E712
        )
        .with_for_update()
    )
    order = result.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="سفارش یافت نشد")

    if order.status != OrderStatus.AWAITING_PAYMENT or order.receipt_submitted_at is not None:
        raise HTTPException(
            status_code=409,
            detail="فقط سفارشی که هنوز رسید برایش ارسال نشده قابل انصراف است",
        )

    try:
        await release_inventory(db, order)
    except RuntimeError:
        raise HTTPException(status_code=409, detail="وضعیت موجودی این سفارش با انصراف سازگار نیست")

    now = datetime.now(timezone.utc)
    order.status = OrderStatus.CANCELLED
    order.cancelled_at = now
    order.cancel_reason = "انصراف مشتری"
    log_order_event(
        db, order, action="cancelled_by_customer", actor_id=current_user.id,
        actor_role="customer", from_status=OrderStatus.AWAITING_PAYMENT.value,
        to_status=OrderStatus.CANCELLED.value,
    )
    await db.commit()

    return await get_my_order(order_id=order_id, db=db, current_user=current_user)
