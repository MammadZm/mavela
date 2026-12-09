import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ProductBase(BaseModel):
    title: str
    slug: str
    description: str | None = None
    image_url: str | None = None
    price: float = Field(gt=0)
    stock_quantity: int = Field(ge=0, default=0)
    low_stock_threshold: int = Field(ge=0, default=5)
    weight_grams: int | None = Field(default=None, ge=1, le=100000)
    is_active: bool = True
    category_id: uuid.UUID | None = None
    discount_percent: float | None = Field(default=None, ge=0, le=100)
    discount_price: float | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def check_single_discount(self):
        """فقط یکی از discount_percent یا discount_price می‌تواند تنظیم شود."""
        if self.discount_percent is not None and self.discount_price is not None:
            raise ValueError("فقط یکی از discount_percent یا discount_price مجاز است")
        return self


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    title: str | None = None
    slug: str | None = None
    description: str | None = None
    image_url: str | None = None
    price: float | None = Field(default=None, gt=0)
    stock_quantity: int | None = Field(default=None, ge=0)
    low_stock_threshold: int | None = Field(default=None, ge=0)
    weight_grams: int | None = Field(default=None, ge=1, le=100000)
    is_active: bool | None = None
    category_id: uuid.UUID | None = None
    discount_percent: float | None = Field(default=None, ge=0, le=100)
    discount_price: float | None = Field(default=None, ge=0)


class StockUpdate(BaseModel):
    """تنظیم مستقیم موجودی یا افزایش/کاهش آن."""
    stock_quantity: int = Field(ge=0)


class ProductRead(ProductBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    final_price: float
    is_out_of_stock: bool
    is_low_stock: bool
    variant_count: int
    created_at: datetime
    updated_at: datetime


class ProductPublicRead(BaseModel):
    """Public product representation: never exposes exact warehouse quantities."""
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    slug: str
    description: str | None
    image_url: str | None
    price: float
    discount_percent: float | None
    discount_price: float | None
    is_active: bool
    category_id: uuid.UUID | None
    final_price: float
    is_out_of_stock: bool
    created_at: datetime
    updated_at: datetime
