import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.core.enums import NotificationType


class NotificationCategoryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=80)


class NotificationCategoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    is_active: bool
    created_at: datetime


class NotificationCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    message: str | None = None
    notif_type: NotificationType = NotificationType.SYSTEM
    category_id: uuid.UUID | None = None
    user_id: uuid.UUID | None = None
    audience: Literal["all", "customers", "admins"] = "all"


class NotificationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    message: str | None
    notif_type: NotificationType
    category_id: uuid.UUID | None = None
    category_name: str | None = None
    group_id: uuid.UUID | None = None
    is_read: bool
    created_at: datetime


class EmailNotificationRequest(BaseModel):
    subject: str
    body: str
    user_id: uuid.UUID | None = None
