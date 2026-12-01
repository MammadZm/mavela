import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.enums import DiscountType


class DiscountCodeCreate(BaseModel):
    code: str
    discount_type: DiscountType
    percent_off: float | None = Field(default=None, ge=0, le=100)
    amount_off: float | None = Field(default=None, ge=0)
    min_purchase_amount: float = Field(ge=0, default=0)
    max_uses: int | None = Field(default=None, gt=0)
    expires_at: datetime | None = None

    @model_validator(mode="after")
    def check_value_matches_type(self):
        """بسته به نوع تخفیف، فیلد متناظر باید مقداردهی شود."""
        if self.discount_type == DiscountType.PERCENT and self.percent_off is None:
            raise ValueError("برای نوع درصدی، percent_off الزامی است")
        if self.discount_type == DiscountType.FIXED and self.amount_off is None:
            raise ValueError("برای نوع مبلغ ثابت، amount_off الزامی است")
        return self


class DiscountCodeUpdate(BaseModel):
    is_active: bool | None = None
    max_uses: int | None = Field(default=None, gt=0)
    expires_at: datetime | None = None


class DiscountCodeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    discount_type: DiscountType
    percent_off: float | None
    amount_off: float | None
    min_purchase_amount: float
    max_uses: int | None
    used_count: int
    is_active: bool
    expires_at: datetime | None
    created_at: datetime
