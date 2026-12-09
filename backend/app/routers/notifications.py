import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models.notification import Notification
from app.models.notification_category import NotificationCategory
from app.models.user import User
from app.core.enums import UserRole
from app.schemas.notification import (
    NotificationCreate,
    NotificationRead,
    NotificationCategoryCreate,
    NotificationCategoryRead,
    EmailNotificationRequest,
)
from app.deps import get_current_user, get_current_admin
from app.services.email_service import send_email

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("/", response_model=list[NotificationRead])
async def list_my_notifications(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Notification)
        .options(selectinload(Notification.category))
        .where(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
    )
    return result.scalars().all()


@router.post("/mark-read/{notification_id}", response_model=NotificationRead)
async def mark_notification_read(
    notification_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Notification).options(selectinload(Notification.category)).where(
            Notification.id == notification_id,
            Notification.user_id == current_user.id,
        )
    )
    notification = result.scalar_one_or_none()
    if notification is None:
        raise HTTPException(status_code=404, detail="اطلاعیه یافت نشد")

    notification.is_read = True
    await db.commit()
    await db.refresh(notification)
    return notification


@router.get("/types", response_model=list[NotificationCategoryRead])
async def list_notification_types(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(
        select(NotificationCategory)
        .where(NotificationCategory.is_active.is_(True))
        .order_by(NotificationCategory.name)
    )
    return result.scalars().all()


@router.post("/types", response_model=NotificationCategoryRead, status_code=201)
async def create_notification_type(
    payload: NotificationCategoryCreate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    name = payload.name.strip()
    if len(name) < 2:
        raise HTTPException(status_code=422, detail="نام نوع اطلاعیه باید حداقل دو نویسه باشد")
    existing = await db.execute(
        select(NotificationCategory).where(func.lower(NotificationCategory.name) == name.lower())
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="این نوع اطلاعیه قبلاً ثبت شده است")
    category = NotificationCategory(name=name, is_active=True)
    db.add(category)
    await db.commit()
    await db.refresh(category)
    return category


@router.delete("/types/{type_id}", status_code=204)
async def deactivate_notification_type(
    type_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(
        select(NotificationCategory).where(NotificationCategory.id == type_id).with_for_update()
    )
    category = result.scalar_one_or_none()
    if category is None:
        raise HTTPException(status_code=404, detail="نوع اطلاعیه پیدا نشد")
    # Soft-delete: historic notifications keep their category label.
    category.is_active = False
    await db.commit()
    return None


@router.post("/send", response_model=list[NotificationRead], status_code=201)
async def send_notification(
    payload: NotificationCreate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    if not payload.title.strip():
        raise HTTPException(status_code=422, detail="عنوان اعلان نمی‌تواند خالی باشد")

    if payload.category_id:
        category_result = await db.execute(
            select(NotificationCategory).where(
                NotificationCategory.id == payload.category_id,
                NotificationCategory.is_active.is_(True),
            )
        )
        if category_result.scalar_one_or_none() is None:
            raise HTTPException(status_code=400, detail="نوع اطلاعیه انتخاب‌شده معتبر یا فعال نیست")

    if payload.user_id:
        target_user_ids = [payload.user_id]
        user_result = await db.execute(select(User.id).where(User.id == payload.user_id, User.is_active.is_(True)))
        if user_result.scalar_one_or_none() is None:
            raise HTTPException(status_code=404, detail="کاربر فعال پیدا نشد")
    else:
        user_query = select(User.id).where(User.is_active.is_(True))

        if payload.audience == "customers":
            user_query = user_query.where(User.role == UserRole.CUSTOMER)
        elif payload.audience == "admins":
            user_query = user_query.where(User.role == UserRole.ADMIN)

        result = await db.execute(user_query)
        target_user_ids = [row[0] for row in result.all()]

    if not target_user_ids:
        raise HTTPException(status_code=404, detail="کاربر فعالی برای ارسال اعلان وجود ندارد")

    group_id = uuid.uuid4()
    notifications = [
        Notification(
            user_id=user_id,
            title=payload.title.strip(),
            message=payload.message,
            notif_type=payload.notif_type,
            category_id=payload.category_id,
            group_id=group_id,
        )
        for user_id in target_user_ids
    ]
    db.add_all(notifications)
    await db.commit()
    saved_result = await db.execute(
        select(Notification)
        .options(selectinload(Notification.category))
        .where(Notification.group_id == group_id)
        .order_by(Notification.created_at.desc())
    )
    return saved_result.scalars().all()


@router.delete("/admin/groups/{group_id}", status_code=200)
async def delete_notification_group(
    group_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(
        select(Notification).where(Notification.group_id == group_id)
    )
    notifications = result.scalars().all()
    if not notifications:
        raise HTTPException(status_code=404, detail="گروه اعلان پیدا نشد")
    deleted_count = len(notifications)
    for notification in notifications:
        await db.delete(notification)
    await db.commit()
    return {"deleted_count": deleted_count}


@router.delete("/admin/{notification_id}", status_code=204)
async def delete_single_admin_notification(
    notification_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(select(Notification).where(Notification.id == notification_id))
    notification = result.scalar_one_or_none()
    if notification is None:
        raise HTTPException(status_code=404, detail="اعلان پیدا نشد")
    await db.delete(notification)
    await db.commit()
    return None


@router.post("/send-email", status_code=202)
async def send_email_notification(
    payload: EmailNotificationRequest,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    if payload.user_id:
        result = await db.execute(select(User).where(User.id == payload.user_id))
        users = [u for u in [result.scalar_one_or_none()] if u]
    else:
        result = await db.execute(select(User).where(User.is_active.is_(True)))
        users = result.scalars().all()

    if not users:
        raise HTTPException(status_code=404, detail="کاربری برای ارسال ایمیل یافت نشد")

    sent_count = 0
    for user in users:
        try:
            send_email(user.email, payload.subject, payload.body)
            sent_count += 1
        except Exception:
            continue
    return {"sent_count": sent_count, "total": len(users)}
