import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.core.enums import OrderStatus


class CartItemAdd(BaseModel):
    product_id: uuid.UUID
    quantity: int = Field(gt=0, default=1)


class CartItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    quantity: int
    unit_price: float


class CartRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    status: OrderStatus
    items: list[CartItemRead]
    total_amount: float
    discount_amount: float


class ApplyDiscountRequest(BaseModel):
    code: str


class CheckoutRequest(BaseModel):
    """درخواست نهایی‌کردن سفارش؛ آدرس ارسال اختیاری است (در غیر این صورت آدرس پروفایل استفاده می‌شود)."""
    shipping_address: str | None = None


class OrderRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    status: OrderStatus
    total_amount: float
    discount_amount: float
    shipping_address: str | None
    recipient_name: str | None
    recipient_phone: str | None
    created_at: datetime
