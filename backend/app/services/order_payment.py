from datetime import timedelta
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.card_payment import CardPaymentDestination

RECEIPT_MEDIA_DIR = Path("/app/media/receipts")
RECEIPT_URL_PREFIX = "/media/receipts/"


def receipt_window() -> timedelta:
    return timedelta(minutes=settings.RECEIPT_WINDOW_MINUTES)


def receipt_warning_lead() -> timedelta:
    """چند دقیقه مانده به پایان مهلت، هشدار به مشتری داده شود."""
    return timedelta(minutes=settings.RECEIPT_WARNING_MINUTES)


async def pick_card_destination(db: AsyncSession) -> CardPaymentDestination | None:
    """کارت مقصد پرداخت: قدیمی‌ترین کارت فعال (انتخاب قطعی، تا صفحه‌ی پرداخت و ثبت رسید یکی باشد)."""
    result = await db.execute(
        select(CardPaymentDestination)
        .where(CardPaymentDestination.is_active == True)  # noqa: E712
        .order_by(CardPaymentDestination.created_at, CardPaymentDestination.id)
        .limit(1)
    )
    return result.scalar_one_or_none()
