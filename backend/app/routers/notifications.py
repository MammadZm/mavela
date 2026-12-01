import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.notification import Notification
from app.models.user import User
from app.schemas.notification import NotificationCreate, NotificationRead, EmailNotificationRequest
from app.deps import get_current_user, get_current_admin
from app.services.email_service import send_email

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("/", response_model=list[NotificationRead])
async def list_my_notifications(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """لیست اطلاعیه‌های داخلی کاربر جاری."""
    result = await db.execute(
        select(Notification).where(Notification.user_id == current_user.id).order_by(Notification.created_at.desc())
    )
    return result.scalars().all()


@router.post("/mark-read/{notification_id}", response_model=NotificationRead)
async def mark_notification_read(
    notification_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """علامت‌گذاری یک اطلاعیه به‌عنوان خوانده‌شده."""
    result = await db.execute(
        select(Notification).where(Notification.id == notification_id, Notification.user_id == current_user.id)
    )
    notification = result.scalar_one_or_none()
    if notification is None:
        raise HTTPException(status_code=404, detail="اطلاعیه یافت نشد")

    notification.is_read = True
    await db.commit()
    await db.refresh(notification)
    return notification


@router.post("/send", response_model=list[NotificationRead], status_code=201)
async def send_notification(
    payload: NotificationCreate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """ارسال اطلاعیه داخلی به یک کاربر خاص یا به همه کاربران (فقط ادمین)."""
    if payload.user_id:
        target_user_ids = [payload.user_id]
    else:
        result = await db.execute(select(User.id).where(User.is_active == True))  # noqa: E712
        target_user_ids = [row[0] for row in result.all()]

    notifications = [
        Notification(
            user_id=user_id,
            title=payload.title,
            message=payload.message,
            notif_type=payload.notif_type,
        )
        for user_id in target_user_ids
    ]
    db.add_all(notifications)
    await db.commit()
    for n in notifications:
        await db.refresh(n)
    return notifications


@router.post("/send-email", status_code=202)
async def send_email_notification(
    payload: EmailNotificationRequest,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """ارسال ایمیل به یک کاربر خاص یا همه کاربران، جدا از اطلاعیه داخلی (فقط ادمین)."""
    if payload.user_id:
        result = await db.execute(select(User).where(User.id == payload.user_id))
        users = [u for u in [result.scalar_one_or_none()] if u]
    else:
        result = await db.execute(select(User).where(User.is_active == True))  # noqa: E712
        users = result.scalars().all()

    if not users:
        raise HTTPException(status_code=404, detail="کاربری برای ارسال ایمیل یافت نشد")

    sent_count = 0
    for user in users:
        try:
            send_email(user.email, payload.subject, payload.body)
            sent_count += 1
        except Exception:
            continue  # در صورت خطای ارسال برای یک کاربر، بقیه ادامه می‌یابد

    return {"sent_count": sent_count, "total": len(users)}
