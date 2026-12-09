import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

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


_DIGIT_MAP = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


class CardPaymentSubmit(BaseModel):
    order_id: uuid.UUID
    source_card_last4: str | None = Field(default=None, max_length=4)
    tracking_code: str | None = Field(default=None, max_length=100)
    # آدرسی که از /payments/card/receipt-upload برگشته است
    receipt_image_url: str = Field(max_length=500)

    @field_validator("source_card_last4", mode="before")
    @classmethod
    def _last4(cls, value):
        if value is None or (isinstance(value, str) and not value.strip()):
            return None
        value = str(value).strip().translate(_DIGIT_MAP)
        if len(value) != 4 or not value.isdigit():
            raise ValueError("چهار رقم آخر کارت باید ۴ رقم باشد")
        return value

    @field_validator("tracking_code", mode="before")
    @classmethod
    def _tracking(cls, value):
        if isinstance(value, str):
            value = value.strip().translate(_DIGIT_MAP)
            return value or None
        return value


class ReceiptUploadResponse(BaseModel):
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
