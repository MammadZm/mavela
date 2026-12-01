import uuid
from abc import ABC, abstractmethod

from fastapi import HTTPException

from app.config import settings


class PaymentGateway(ABC):
    """رابط انتزاعی درگاه پرداخت آنلاین؛ پیاده‌سازی‌های واقعی (زرین‌پال و ...) از این ارث‌بری می‌کنند."""

    @abstractmethod
    async def initiate_payment(self, order_id: uuid.UUID, amount: float) -> dict:
        """شروع تراکنش؛ خروجی شامل payment_url و authority است."""
        raise NotImplementedError

    @abstractmethod
    async def verify_payment(self, authority: str) -> dict:
        """تایید تراکنش پس از بازگشت از درگاه؛ خروجی شامل is_paid و ref_id است."""
        raise NotImplementedError


class SandboxPaymentGateway(PaymentGateway):
    """پیاده‌سازی نمونه برای توسعه/تست - هیچ تراکنش واقعی انجام نمی‌دهد (فقط غیر production)."""

    async def initiate_payment(self, order_id: uuid.UUID, amount: float) -> dict:
        authority = f"SANDBOX-{order_id}"
        return {
            "payment_url": f"https://sandbox.local/pay?authority={authority}",
            "authority": authority,
        }

    async def verify_payment(self, authority: str) -> dict:
        # در نسخه نمونه همیشه موفق فرض می‌شود
        return {"is_paid": True, "ref_id": f"REF-{authority}"}


def get_payment_gateway() -> PaymentGateway:
    """نقطه تعویض درگاه در آینده.

    در production تا زمانی که درگاه واقعی پیاده نشده، Sandbox هرگز برگردانده نمی‌شود
    (چون همیشه «پرداخت موفق» برمی‌گرداند). هنگام افزودن درگاه واقعی، همین‌جا آن را برگردانید.
    """
    if settings.is_production:
        raise HTTPException(
            status_code=503,
            detail="درگاه پرداخت آنلاین هنوز برای محیط واقعی پیکربندی نشده است",
        )
    return SandboxPaymentGateway()
