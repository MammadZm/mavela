import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ProductVariantCreate(BaseModel):
    name: str | None = Field(default=None, max_length=100)
    color_code: str | None = Field(
        default=None,
        pattern=r"^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$"
    )
    color_number: str | None = Field(default=None, max_length=50)
    is_active: bool = True
    sort_order: int = Field(default=0, ge=0)
    stock_quantity: int = Field(default=0, ge=0)
    low_stock_threshold: int = Field(default=5, ge=0)


class ProductVariantUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=100)
    color_code: str | None = Field(
        default=None,
        pattern=r"^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$"
    )
    color_number: str | None = Field(default=None, max_length=50)
    is_active: bool | None = None
    sort_order: int | None = Field(default=None, ge=0)
    stock_quantity: int | None = Field(default=None, ge=0)
    low_stock_threshold: int | None = Field(default=None, ge=0)


class ProductVariantRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    name: str | None
    color_code: str | None
    color_number: str | None
    image_url: str | None
    is_active: bool
    sort_order: int
    stock_quantity: int
    reserved_quantity: int
    low_stock_threshold: int
    available_quantity: int
    created_at: datetime
    updated_at: datetime


class ProductVariantPublicRead(BaseModel):
    """Public color data without stock counts."""
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    name: str | None
    color_code: str | None
    color_number: str | None
    image_url: str | None
    is_active: bool
    sort_order: int
    is_out_of_stock: bool
    created_at: datetime
    updated_at: datetime
