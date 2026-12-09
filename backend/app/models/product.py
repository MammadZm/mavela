import uuid
from datetime import datetime

from sqlalchemy import String, Integer, Numeric, DateTime, ForeignKey, Boolean, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func
from sqlalchemy import inspect
from sqlalchemy.orm.attributes import NO_VALUE

from app.database import Base


class Product(Base):
    __tablename__ = "products"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    slug: Mapped[str] = mapped_column(String(275), unique=True, index=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    price: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)

    # تخفیف محصول: یا درصدی و یا قیمت ثابت تخفیف‌خورده (هر دو هم‌زمان مجاز نیست)
    discount_percent: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)
    discount_price: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)

    stock_quantity: Mapped[int] = mapped_column(Integer, default=0)
    reserved_quantity: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    low_stock_threshold: Mapped[int] = mapped_column(Integer, default=5)
    # وزن یک عدد از محصول (گرم)؛ اگر خالی باشد وزن پیش‌فرض تنظیمات ارسال استفاده می‌شود
    weight_grams: Mapped[int | None] = mapped_column(Integer, nullable=True)

    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("categories.id"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    category: Mapped["Category"] = relationship(back_populates="products")
    order_items: Mapped[list["OrderItem"]] = relationship(back_populates="product")
    variants: Mapped[list["ProductVariant"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )

    gallery_images: Mapped[list["ProductImage"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )

    @property
    def final_price(self) -> float:
        """قیمت نهایی محصول پس از اعمال تخفیف (اگر وجود داشته باشد)."""
        price = float(self.price)
        if self.discount_price is not None:
            return float(self.discount_price)
        if self.discount_percent is not None:
            return round(price * (1 - float(self.discount_percent) / 100), 2)
        return price

    @property
    def is_out_of_stock(self) -> bool:
        variants_state = inspect(self).attrs.variants.loaded_value
        if variants_state is not NO_VALUE and variants_state:
            return not any(v.is_active and v.available_quantity > 0 for v in variants_state)
        return self.stock_quantity <= self.reserved_quantity

    @property
    def is_low_stock(self) -> bool:
        variants_state = inspect(self).attrs.variants.loaded_value
        if variants_state is not NO_VALUE and variants_state:
            return any(
                v.is_active and 0 < v.available_quantity <= v.low_stock_threshold
                for v in variants_state
            )
        available = max(0, self.stock_quantity - self.reserved_quantity)
        return 0 < available <= self.low_stock_threshold

    @property
    def variant_count(self) -> int:
        variants_state = inspect(self).attrs.variants.loaded_value
        return len(variants_state) if variants_state is not NO_VALUE else 0
