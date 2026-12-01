import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.core.enums import NotificationType


class NotificationCreate(BaseModel):
    title: str
    message: str | None = None
    notif_type: NotificationType = NotificationType.SYSTEM
    user_id: uuid.UUID | None = None  # None یعنی ارسال به همه کاربران


class NotificationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    message: str | None
    notif_type: NotificationType
    is_read: bool
    created_at: datetime


class EmailNotificationRequest(BaseModel):
    subject: str
    body: str
    user_id: uuid.UUID | None = None  # None یعنی ارسال به همه کاربران
