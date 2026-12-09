import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.core.enums import OrderStatus, PaymentStatus
from app.schemas.cart import CartItemRead


class OrderDestinationCard(BaseModel):
    """کارتی که مشتری باید مبلغ را به آن واریز کند."""

    card_number: str
    owner_name: str
    bank_name: str | None = None


class OrderPaymentInfo(BaseModel):
    status: PaymentStatus
    amount: float
    tracking_code: str | None = None
    created_at: datetime


class OrderDetail(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    status: OrderStatus
    created_at: datetime
    items: list[CartItemRead]

    total_amount: float
    discount_amount: float
    shipping_cost: float
    payable_amount: float

    recipient_name: str | None
    recipient_phone: str | None
    shipping_province: str | None
    shipping_city: str | None
    shipping_address: str | None
    shipping_postal_code: str | None
    shipping_service_name: str | None = None
    shipping_eta: str | None = None

    receipt_deadline_at: datetime | None = None
    receipt_submitted_at: datetime | None = None

    tracking_code: str | None = None
    shipped_at: datetime | None = None
    delivered_at: datetime | None = None
    cancelled_at: datetime | None = None
    cancel_reason: str | None = None

    # برای تایمر: طول کل مهلت و ساعت سرور (تا به ساعت دستگاه مشتری وابسته نباشیم)
    receipt_window_seconds: int
    server_time: datetime

    payment: OrderPaymentInfo | None = None
    destination: OrderDestinationCard | None = None


class OrderSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    status: OrderStatus
    created_at: datetime
    payable_amount: float
    receipt_deadline_at: datetime | None = None
    receipt_submitted_at: datetime | None = None
    items_count: int
