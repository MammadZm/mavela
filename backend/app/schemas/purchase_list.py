import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.core.enums import PurchaseListStatus


class PurchaseListCreate(BaseModel):
    product_id: uuid.UUID
    requested_quantity: int = Field(gt=0)
    supplier_name: str | None = None
    supplier_contact: str | None = None
    note: str | None = None


class PurchaseListUpdate(BaseModel):
    status: PurchaseListStatus | None = None
    supplier_name: str | None = None
    supplier_contact: str | None = None
    note: str | None = None
    requested_quantity: int | None = Field(default=None, gt=0)


class PurchaseListRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    requested_quantity: int
    supplier_name: str | None
    supplier_contact: str | None
    note: str | None
    status: PurchaseListStatus
    created_at: datetime
    updated_at: datetime
