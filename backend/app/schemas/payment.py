import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.core.enums import PaymentStatus


class CardDestinationCreate(BaseModel):
    card_number: str = Field(min_length=16, max_length=20)
    owner_name: str
    bank_name: str | None = None


class CardDestinationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    card_number: str
    owner_name: str
    bank_name: str | None
    is_active: bool


class CardPaymentSubmit(BaseModel):
    order_id: uuid.UUID
    source_card_last4: str | None = Field(default=None, min_length=4, max_length=4)
    tracking_code: str | None = None
    receipt_image_url: str


class CardPaymentReview(BaseModel):
    approve: bool
    note: str | None = None


class CardPaymentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    order_id: uuid.UUID
    amount: float
    tracking_code: str | None
    receipt_image_url: str | None
    status: PaymentStatus
    created_at: datetime


class OnlinePaymentInitRequest(BaseModel):
    order_id: uuid.UUID


class OnlinePaymentInitResponse(BaseModel):
    payment_url: str
    authority: str


class OnlinePaymentVerifyRequest(BaseModel):
    authority: str
    status: str
