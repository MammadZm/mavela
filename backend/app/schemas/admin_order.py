import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.enums import OrderStatus, PaymentStatus

_DIGIT_MAP = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


class AdminOrderRow(BaseModel):
    id: uuid.UUID
    status: OrderStatus
    created_at: datetime
    customer_name: str | None
    customer_phone: str | None
    recipient_name: str | None
    shipping_city: str | None
    payable_amount: float
    items_count: int
    tracking_code: str | None = None
    receipt_pending: bool = False


class AdminOrderList(BaseModel):
    items: list[AdminOrderRow]
    total: int
    page: int
    page_size: int
    status_counts: dict[str, int]


class AdminOrderItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    product_title: str | None = None
    variant_name_snapshot: str | None = None
    quantity: int
    unit_price: float


class AdminOrderPayment(BaseModel):
    id: uuid.UUID
    status: PaymentStatus
    amount: float
    tracking_code: str | None
    source_card_last4: str | None
    destination_card_number: str | None
    receipt_image_url: str | None
    created_at: datetime
    reviewed_at: datetime | None


class AdminOrderEvent(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    action: str
    actor_role: str
    from_status: str | None
    to_status: str | None
    note: str | None
    created_at: datetime


class AdminOrderDetail(BaseModel):
    id: uuid.UUID
    status: OrderStatus
    created_at: datetime
    customer_id: uuid.UUID
    customer_name: str | None
    customer_phone: str | None
    customer_email: str | None

    items: list[AdminOrderItem]
    total_amount: float
    discount_amount: float
    discount_code: str | None
    shipping_cost: float
    payable_amount: float

    recipient_name: str | None
    recipient_phone: str | None
    shipping_province: str | None
    shipping_city: str | None
    shipping_address: str | None
    shipping_postal_code: str | None
    shipping_courier_code: str | None
    shipping_service_name: str | None
    shipping_eta: str | None
    shipping_collection_type: str | None
    shipping_package: dict | None

    tracking_code: str | None
    shipped_at: datetime | None
    delivered_at: datetime | None
    cancelled_at: datetime | None
    cancel_reason: str | None
    admin_note: str | None
    inventory_status: str

    payments: list[AdminOrderPayment]
    events: list[AdminOrderEvent]
    # وضعیت‌هایی که ادمین می‌تواند از وضعیت فعلی به آن‌ها برود
    allowed_transitions: list[OrderStatus]


class OrderStatusChange(BaseModel):
    status: OrderStatus
    tracking_code: str | None = Field(default=None, max_length=100)
    reason: str | None = Field(default=None, max_length=300)

    @field_validator("tracking_code", "reason", mode="before")
    @classmethod
    def _clean(cls, value):
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value

    @field_validator("tracking_code")
    @classmethod
    def _tracking_digits(cls, value):
        return value.translate(_DIGIT_MAP) if value else value


class OrderNoteUpdate(BaseModel):
    admin_note: str | None = Field(default=None, max_length=1000)

    @field_validator("admin_note", mode="before")
    @classmethod
    def _clean(cls, value):
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value
