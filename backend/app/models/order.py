import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Enum, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.sql import func

from app.database import Base
from app.core.enums import OrderStatus


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    status: Mapped[OrderStatus] = mapped_column(
        Enum(OrderStatus, name="order_status"), default=OrderStatus.PENDING
    )
    # سبد خرید فعال با status=PENDING و is_cart=True نمایش داده می‌شود
    is_cart: Mapped[bool] = mapped_column(default=True)

    total_amount: Mapped[float] = mapped_column(Numeric(12, 2), default=0)
    discount_amount: Mapped[float] = mapped_column(Numeric(12, 2), default=0)
    discount_code_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("discount_codes.id"), nullable=True
    )
    shipping_address: Mapped[str | None] = mapped_column(String(500), nullable=True)
    shipping_province: Mapped[str | None] = mapped_column(String(100), nullable=True)
    shipping_city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    shipping_postal_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    recipient_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    recipient_phone: Mapped[str | None] = mapped_column(String(20), nullable=True)

    # ارسال (تومان) و اطلاعات سرویس انتخاب‌شده از پستکس
    shipping_cost: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False, default=0, server_default="0")
    shipping_city_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    shipping_courier_code: Mapped[str | None] = mapped_column(String(50), nullable=True)
    shipping_service_type: Mapped[str | None] = mapped_column(String(50), nullable=True)
    shipping_service_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    shipping_eta: Mapped[str | None] = mapped_column(String(100), nullable=True)
    shipping_collection_type: Mapped[str | None] = mapped_column(String(30), nullable=True)
    # ابعاد و وزن بسته؛ ادمین می‌تواند برای هر سفارش دستی عوض کند
    shipping_package: Mapped[dict | None] = mapped_column(JSONB, nullable=True)

    inventory_status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="none", server_default="none"
    )
    receipt_deadline_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    receipt_warning_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    receipt_submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_admin_reminder_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    inventory_reserved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    inventory_finalized_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    inventory_released_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # پیگیری و پایان چرخه‌ی سفارش
    tracking_code: Mapped[str | None] = mapped_column(String(100), nullable=True)
    shipped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancel_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    admin_note: Mapped[str | None] = mapped_column(String(1000), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    @property
    def payable_amount(self) -> float:
        """مبلغ قابل پرداخت مشتری: کالاها (پس از تخفیف) + هزینه ارسال."""
        return round(float(self.total_amount or 0) + float(self.shipping_cost or 0), 2)

    user: Mapped["User"] = relationship(back_populates="orders")
    items: Mapped[list["OrderItem"]] = relationship(back_populates="order", cascade="all, delete-orphan")
    discount_code: Mapped["DiscountCode"] = relationship(back_populates="orders")
    card_payments: Mapped[list["CardPayment"]] = relationship(back_populates="order")
