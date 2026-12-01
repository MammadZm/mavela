from fastapi import APIRouter, Depends
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import get_current_admin
from app.models.user import User
from app.schemas.user import UserRead

router = APIRouter(prefix="/users", tags=["admin-users"])


@router.get("/", response_model=list[UserRead])
async def list_users(
    search: str | None = None,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """لیست کاربران با جست‌وجوی اختیاری در نام، ایمیل و تلفن (فقط ادمین)."""
    query = select(User).order_by(User.created_at.desc())
    if search:
        like = f"%{search}%"
        query = query.where(
            or_(User.full_name.ilike(like), User.email.ilike(like), User.phone_number.ilike(like))
        )
    result = await db.execute(query)
    return result.scalars().all()
