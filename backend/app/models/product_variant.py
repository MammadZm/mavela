import uuid
from datetime import datetime

from sqlalchemy import (
    String, Integer, Boolean, DateTime, ForeignKey
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func

from app.database import Base


class ProductVariant(Base):
    __tablename__ = "product_variants"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )

    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # نام رنگ، مانند مشکی یا قهوه‌ای
    name: Mapped[str | None] = mapped_column(
        String(100), nullable=True
    )

    # کد رنگ اختیاری، مانند #8B4513
    color_code: Mapped[str | None] = mapped_column(
        String(7), nullable=True
    )

    # شماره رنگ اختیاری
    color_number: Mapped[str | None] = mapped_column(
        String(50), nullable=True
    )

    # تصویر اختصاصی این رنگ؛ پس از آپلود به WebP تبدیل می‌شود
    image_url: Mapped[str | None] = mapped_column(
        String(500), nullable=True
    )

    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )

    sort_order: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )

    stock_quantity: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    reserved_quantity: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    low_stock_threshold: Mapped[int] = mapped_column(
        Integer, nullable=False, default=5, server_default="5"
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    @property
    def available_quantity(self) -> int:
        return max(0, self.stock_quantity - self.reserved_quantity)

    @property
    def is_out_of_stock(self) -> bool:
        return self.available_quantity <= 0

    product: Mapped["Product"] = relationship(
        back_populates="variants"
    )

    images: Mapped[list["ProductVariantImage"]] = relationship(
        back_populates="variant", cascade="all, delete-orphan"
    )
