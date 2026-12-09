import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

CollectionType = Literal["pick_up", "courier_drop_off", "postex_drop_off"]


class ServiceRef(BaseModel):
    courier_code: str = Field(min_length=1, max_length=50)
    service_type: str = Field(min_length=1, max_length=50)
    label: str | None = Field(default=None, max_length=150)


class ShippingSettingsRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    is_enabled: bool
    origin_city_id: int
    origin_city_name: str
    collection_type: CollectionType
    default_weight_grams: int
    default_preset_id: uuid.UUID | None
    fallback_fee: int | None
    include_pickup_in_price: bool
    enabled_services: list[ServiceRef]


class ShippingSettingsUpdate(BaseModel):
    is_enabled: bool | None = None
    origin_city_id: int | None = Field(default=None, ge=1)
    origin_city_name: str | None = Field(default=None, min_length=1, max_length=100)
    collection_type: CollectionType | None = None
    default_weight_grams: int | None = Field(default=None, ge=1, le=100000)
    default_preset_id: uuid.UUID | None = None
    clear_default_preset: bool = False
    fallback_fee: int | None = Field(default=None, ge=0, le=100_000_000)
    clear_fallback_fee: bool = False
    include_pickup_in_price: bool | None = None
    enabled_services: list[ServiceRef] | None = None


class PresetBase(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    length: int = Field(ge=1, le=200)
    width: int = Field(ge=1, le=200)
    height: int = Field(ge=1, le=200)
    box_type_id: int = Field(ge=1)
    packaging_weight_grams: int = Field(default=0, ge=0, le=10000)
    is_active: bool = True
    sort_order: int = 0


class PresetCreate(PresetBase):
    pass


class PresetUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    length: int | None = Field(default=None, ge=1, le=200)
    width: int | None = Field(default=None, ge=1, le=200)
    height: int | None = Field(default=None, ge=1, le=200)
    box_type_id: int | None = Field(default=None, ge=1)
    packaging_weight_grams: int | None = Field(default=None, ge=0, le=10000)
    is_active: bool | None = None
    sort_order: int | None = None


class PresetRead(PresetBase):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID


class CityRead(BaseModel):
    city_id: int
    city_name: str
    province_name: str
    full_name: str


class QuoteRequest(BaseModel):
    to_city_id: int = Field(ge=1)


class AdminQuoteRequest(BaseModel):
    to_city_id: int = Field(ge=1)
    weight_grams: int | None = Field(default=None, ge=1, le=100000)
    preset_id: uuid.UUID | None = None
    value_toman: int | None = Field(default=None, ge=0)


class ShippingOption(BaseModel):
    id: str
    courier_code: str
    service_type: str
    name: str
    price: int  # تومان، همان مبلغی که مشتری می‌پردازد
    eta: str | None = None
    is_fallback: bool = False


class QuoteResponse(BaseModel):
    options: list[ShippingOption]
    package: dict
