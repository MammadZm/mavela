import uuid
from datetime import datetime

from sqlalchemy import String, Integer, DateTime, ForeignKey, Enum, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func

from app.database import Base
from app.core.enums import PurchaseListStatus


class PurchaseList(Base):
    """سفارش خرید از تامین‌کننده برای تامین مجدد محصولات کم‌موجود یا تمام‌شده."""

    __tablename__ = "purchase_lists"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id"), nullable=False
    )
    variant_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True, index=True
    )
    variant_name_snapshot: Mapped[str | None] = mapped_column(String(100), nullable=True)
    variant_color_code_snapshot: Mapped[str | None] = mapped_column(String(7), nullable=True)
    variant_color_number_snapshot: Mapped[str | None] = mapped_column(String(50), nullable=True)
    requested_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    supplier_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    supplier_contact: Mapped[str | None] = mapped_column(String(200), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[PurchaseListStatus] = mapped_column(
        Enum(PurchaseListStatus, name="purchase_list_status"), default=PurchaseListStatus.DRAFT
    )
    created_by_admin_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    product: Mapped["Product"] = relationship()
