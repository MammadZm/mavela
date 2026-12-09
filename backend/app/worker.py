import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import or_, select, text

from app.database import AsyncSessionLocal, engine
from app.core.enums import NotificationType, OrderStatus, UserRole
from app.models.order import Order
from app.models.notification import Notification
from app.models.user import User
from app.config import settings
from app.services.inventory_reservation import release_inventory
from app.services.order_events import log_order_event
from app.services.order_payment import receipt_warning_lead

POLL_SECONDS = 10
BATCH_SIZE = 100
WORKER_LOCK_ID = 781234569

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger("mavela.worker")

_FA_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")


def fa_number(value: int) -> str:
    return str(value).translate(_FA_DIGITS)


def window_text(minutes: int) -> str:
    """۶۰ دقیقه را «۱ ساعت» و بقیه را «n دقیقه» می‌نویسد."""
    if minutes % 60 == 0:
        return f"{fa_number(minutes // 60)} ساعت"
    return f"{fa_number(minutes)} دقیقه"


async def process_order(order_id):
    async with AsyncSessionLocal() as db:
        async with db.begin():
            result = await db.execute(
                select(Order)
                .where(Order.id == order_id)
                .with_for_update(skip_locked=True)
            )
            order = result.scalar_one_or_none()

            if order is None:
                return

            if (
                order.is_cart
                or order.status != OrderStatus.AWAITING_PAYMENT
                or order.inventory_status != "reserved"
            ):
                return

            now = datetime.now(timezone.utc)

            # Expire orders without a submitted receipt.
            if (
                order.receipt_submitted_at is None
                and order.receipt_deadline_at is not None
                and order.receipt_deadline_at <= now
            ):
                await release_inventory(db, order)
                order.status = OrderStatus.CANCELLED
                order.cancelled_at = now
                order.cancel_reason = "پایان مهلت ارسال رسید"
                log_order_event(
                    db, order, action="expired", from_status=OrderStatus.AWAITING_PAYMENT.value,
                    to_status=OrderStatus.CANCELLED.value, note=order.cancel_reason,
                )

                db.add(
                    Notification(
                        user_id=order.user_id,
                        title="سفارش منقضی شد",
                        message=(
                            f"مهلت ارسال رسید پرداخت ({window_text(settings.RECEIPT_WINDOW_MINUTES)}) به پایان رسید. "
                            "سفارش لغو و موجودی آزاد شد. برای خرید مجدد، "
                            "لطفاً سفارش جدید ثبت کنید."
                        ),
                        notif_type=NotificationType.ORDER_UPDATE,
                    )
                )

                logger.info("Order %s expired", order.id)
                return

            # Customer warning shortly before the deadline.
            warning_lead = receipt_warning_lead()
            if (
                order.receipt_submitted_at is None
                and order.receipt_deadline_at is not None
                and order.receipt_warning_sent_at is None
                and now >= order.receipt_deadline_at - warning_lead
            ):
                lead_text = window_text(settings.RECEIPT_WARNING_MINUTES)
                db.add(
                    Notification(
                        user_id=order.user_id,
                        title=f"{lead_text} تا پایان مهلت ارسال رسید",
                        message=(
                            f"فقط {lead_text} برای ارسال تصویر رسید پرداخت فرصت دارید. "
                            "در صورت ارسال‌نکردن رسید، سفارش به‌صورت خودکار لغو می‌شود."
                        ),
                        notif_type=NotificationType.ORDER_UPDATE,
                    )
                )
                order.receipt_warning_sent_at = now
                logger.info("Receipt warning sent for order %s", order.id)

            # Admin reminders every 2 minutes, but only once a receipt is waiting for
            # review: before that the admin cannot act, and with a long receipt window
            # it would mean dozens of pointless reminders per order.
            reminder_due = order.receipt_submitted_at is not None and (
                order.last_admin_reminder_at is None
                or order.last_admin_reminder_at <= now - timedelta(minutes=2)
            )

            if reminder_due:
                admins_result = await db.execute(
                    select(User).where(
                        User.role == UserRole.ADMIN,
                        User.is_active.is_(True),
                    )
                )
                admins = list(admins_result.scalars().all())

                # Advance reminder time even when no active admin exists.
                order.last_admin_reminder_at = now

                if admins:
                    title = "یادآوری: رسید در انتظار بررسی"
                    message = (
                        f"برای سفارش {order.id} رسید پرداخت ثبت شده "
                        "و منتظر بررسی و تصمیم مدیر است."
                    )

                    db.add_all(
                        [
                            Notification(
                                user_id=admin.id,
                                title=title,
                                message=message,
                                notif_type=NotificationType.ORDER_UPDATE,
                            )
                            for admin in admins
                        ]
                    )
                    logger.info(
                        "Admin reminders created for order %s",
                        order.id,
                    )


async def process_due_orders():
    now = datetime.now(timezone.utc)

    reminder_due = Order.receipt_submitted_at.is_not(None) & or_(
        Order.last_admin_reminder_at.is_(None),
        Order.last_admin_reminder_at <= now - timedelta(minutes=2),
    )

    warning_lead = receipt_warning_lead()

    warning_due = (
        Order.receipt_submitted_at.is_(None)
        & Order.receipt_warning_sent_at.is_(None)
        & Order.receipt_deadline_at.is_not(None)
        & (Order.receipt_deadline_at > now)
        & (Order.receipt_deadline_at <= now + warning_lead)
    )

    expiration_due = (
        Order.receipt_submitted_at.is_(None)
        & Order.receipt_deadline_at.is_not(None)
        & (Order.receipt_deadline_at <= now)
    )

    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(Order.id)
            .where(
                Order.is_cart.is_(False),
                Order.status == OrderStatus.AWAITING_PAYMENT,
                Order.inventory_status == "reserved",
                or_(expiration_due, warning_due, reminder_due),
            )
            .order_by(Order.updated_at)
            .limit(BATCH_SIZE)
        )
        order_ids = list(result.scalars().all())

    for order_id in order_ids:
        try:
            await process_order(order_id)
        except Exception:
            logger.exception("Failed processing order %s", order_id)


async def main():
    logger.info("Mavela worker starting")

    async with engine.connect() as lock_connection:
        while True:
            result = await lock_connection.execute(
                text("SELECT pg_try_advisory_lock(:lock_id)"),
                {"lock_id": WORKER_LOCK_ID},
            )
            acquired = result.scalar_one()
            await lock_connection.commit()

            if acquired:
                break

            logger.warning(
                "Another worker owns the lock. Retrying in 30 seconds."
            )
            await asyncio.sleep(30)

        logger.info("Worker lock acquired")

        try:
            while True:
                try:
                    await process_due_orders()
                except Exception:
                    logger.exception("Worker polling cycle failed")

                await asyncio.sleep(POLL_SECONDS)

        finally:
            try:
                await lock_connection.execute(
                    text("SELECT pg_advisory_unlock(:lock_id)"),
                    {"lock_id": WORKER_LOCK_ID},
                )
                await lock_connection.commit()
                logger.info("Worker lock released")
            except Exception:
                logger.exception("Could not release worker lock")

    await engine.dispose()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        logger.info("Worker stopped")
