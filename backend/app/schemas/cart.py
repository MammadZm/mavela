import re
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.enums import OrderStatus


class CartItemAdd(BaseModel):
    product_id: uuid.UUID
    variant_id: uuid.UUID | None = None
    quantity: int = Field(ge=1, le=99, default=1)


class CartItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    variant_id: uuid.UUID | None = None
    variant_name_snapshot: str | None = None
    variant_color_code_snapshot: str | None = None
    variant_color_number_snapshot: str | None = None
    quantity: int
    unit_price: float
    product_title: str
    product_image_url: str | None = None


class CartItemUpdate(BaseModel):
    quantity: int = Field(ge=1, le=99)


class CartRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    status: OrderStatus
    items: list[CartItemRead]
    total_amount: float
    discount_amount: float


class ApplyDiscountRequest(BaseModel):
    code: str


_DIGIT_MAP = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


def _latin_digits(value: str) -> str:
    return value.translate(_DIGIT_MAP)


class CheckoutRequest(BaseModel):
    """ثبت نهایی سفارش: گیرنده، آدرس، شهر مقصد (از پستکس) و گزینه ارسال انتخاب‌شده.

    مبلغ ارسال از کلاینت گرفته نمی‌شود؛ سرور هنگام ثبت دوباره از پستکس قیمت می‌گیرد.
    """

    recipient_name: str = Field(min_length=2, max_length=150)
    recipient_phone: str = Field(min_length=10, max_length=20)
    province: str = Field(min_length=2, max_length=100)
    city: str = Field(min_length=2, max_length=100)
    city_id: int = Field(ge=1)
    address: str = Field(min_length=8, max_length=500)
    postal_code: str = Field(min_length=10, max_length=10)
    shipping_option_id: str = Field(min_length=3, max_length=120)
    save_to_profile: bool = False

    @field_validator("recipient_phone", "postal_code", mode="before")
    @classmethod
    def _digits_to_latin(cls, value):
        return _latin_digits(value.strip()) if isinstance(value, str) else value

    @field_validator("postal_code")
    @classmethod
    def _postal_code_digits(cls, value: str) -> str:
        if not re.fullmatch(r"\d{10}", value):
            raise ValueError("کد پستی باید ۱۰ رقم باشد")
        return value

    @field_validator("recipient_name", "province", "city", "address", "shipping_option_id")
    @classmethod
    def _strip(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("مقدار واردشده کوتاه است")
        return value


class OrderRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    status: OrderStatus
    total_amount: float
    discount_amount: float
    shipping_cost: float
    payable_amount: float
    shipping_address: str | None
    recipient_name: str | None
    recipient_phone: str | None
    receipt_deadline_at: datetime | None = None
    created_at: datetime
