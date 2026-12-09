import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ProductImageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID | None = None
    variant_id: uuid.UUID | None = None
    image_url: str
    sort_order: int
    created_at: datetime


class ImageOrderUpdate(BaseModel):
    image_ids: list[uuid.UUID] = Field(min_length=1, max_length=50)
