import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import get_current_admin
from app.core.enums import UserRole
from app.models.user import User
from app.schemas.user import UserRead, AdminUserUpdate
from app.security import hash_password
from app.routers.auth import normalize_phone

router = APIRouter(prefix="/users", tags=["admin-users"])


@router.get("/", response_model=list[UserRead])
async def list_users(
    search: str | None = None,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_admin),
):
    query = select(User).order_by(User.created_at.desc())
    if search:
        like = f"%{search}%"
        query = query.where(or_(User.full_name.ilike(like), User.email.ilike(like), User.phone_number.ilike(like)))
    result = await db.execute(query)
    return result.scalars().all()


@router.patch("/{user_id}", response_model=UserRead)
async def update_user_by_admin(
    user_id: uuid.UUID,
    payload: AdminUserUpdate,
    db: AsyncSession = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    result = await db.execute(select(User).where(User.id == user_id).with_for_update())
    target = result.scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=404, detail="کاربر پیدا نشد")

    data = payload.model_dump(exclude_unset=True)
    new_role = data.pop("role")
    new_active = data.pop("is_active")
    new_password = data.pop("password", None)

    if target.id == current_admin.id and (new_role != UserRole.ADMIN or not new_active):
        raise HTTPException(status_code=400, detail="نمی‌توانید نقش یا وضعیت حساب مدیریتی خودتان را تغییر دهید")

    if target.role == UserRole.ADMIN and (new_role != UserRole.ADMIN or not new_active) and target.is_active:
        count_result = await db.execute(
            select(func.count(User.id)).where(User.role == UserRole.ADMIN, User.is_active.is_(True))
        )
        if int(count_result.scalar_one() or 0) <= 1:
            raise HTTPException(status_code=400, detail="آخرین مدیر فعال را نمی‌توان غیرفعال یا به مشتری تبدیل کرد")

    if data.get("phone_number"):
        data["phone_number"] = normalize_phone(data["phone_number"])
    elif "phone_number" in data:
        data["phone_number"] = None
    if data.get("phone_number"):
        duplicate = await db.execute(select(User.id).where(User.phone_number == data["phone_number"], User.id != target.id))
        if duplicate.scalar_one_or_none():
            raise HTTPException(status_code=409, detail="این شماره موبایل متعلق به حساب دیگری است")

    if "email" in data and data["email"]:
        data["email"] = str(data["email"]).lower()
        duplicate = await db.execute(select(User.id).where(User.email == data["email"], User.id != target.id))
        if duplicate.scalar_one_or_none():
            raise HTTPException(status_code=409, detail="این ایمیل متعلق به حساب دیگری است")

    if data.get("postal_code") and not (len(data["postal_code"]) == 10 and data["postal_code"].isdigit()):
        raise HTTPException(status_code=422, detail="کد پستی باید ۱۰ رقم انگلیسی باشد")

    if "phone_number" in data and data["phone_number"] != target.phone_number:
        target.phone_verified_at = None

    for field, value in data.items():
        setattr(target, field, value)
    target.role = new_role
    target.is_active = new_active
    if new_password:
        target.hashed_password = hash_password(new_password)
        target.password_changed_at = datetime.now(timezone.utc)
        target.failed_login_count = 0
        target.locked_until = None

    await db.commit()
    await db.refresh(target)
    return target
