import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.database import Base


class PackagePreset(Base):
    """اندازه‌های پرتکرار بسته (جعبه) که ادمین تعریف می‌کند."""

    __tablename__ = "package_presets"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    length: Mapped[int] = mapped_column(Integer, nullable=False)  # cm
    width: Mapped[int] = mapped_column(Integer, nullable=False)
    height: Mapped[int] = mapped_column(Integer, nullable=False)
    box_type_id: Mapped[int] = mapped_column(Integer, nullable=False)  # شناسه جعبه در پستکس
    packaging_weight_grams: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ShippingSetting(Base):
    """تنظیمات ارسال؛ فقط یک ردیف دارد."""

    __tablename__ = "shipping_settings"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    origin_city_id: Mapped[int] = mapped_column(Integer, nullable=False, default=371, server_default="371")
    origin_city_name: Mapped[str] = mapped_column(String(100), nullable=False, default="زنجان", server_default="زنجان")
    # pick_up | courier_drop_off | postex_drop_off
    collection_type: Mapped[str] = mapped_column(String(30), nullable=False, default="pick_up", server_default="pick_up")
    default_weight_grams: Mapped[int] = mapped_column(Integer, nullable=False, default=300, server_default="300")
    default_preset_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("package_presets.id", ondelete="SET NULL"), nullable=True
    )
    # هزینه ثابت (تومان) وقتی پستکس پاسخ ندهد؛ خالی یعنی در این حالت سفارش ثبت نشود
    fallback_fee: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # هزینه جمع‌آوری از محل جزو هزینه‌ی فروشنده است؛ اگر روشن شود به مشتری هم اضافه می‌شود
    include_pickup_in_price: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    enabled_services: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
