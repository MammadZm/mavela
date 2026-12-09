import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.order import Order
from app.models.order_event import OrderEvent


def log_order_event(
    db: AsyncSession,
    order: Order,
    *,
    action: str,
    actor_id: uuid.UUID | None = None,
    actor_role: str = "system",
    from_status: str | None = None,
    to_status: str | None = None,
    note: str | None = None,
) -> None:
    """رویداد را در همان تراکنش جاری ثبت می‌کند (با commit تراکنش اصلی ذخیره می‌شود)."""
    db.add(
        OrderEvent(
            order_id=order.id,
            actor_user_id=actor_id,
            actor_role=actor_role,
            action=action,
            from_status=from_status,
            to_status=to_status,
            note=(note or None) and note[:500],
        )
    )
