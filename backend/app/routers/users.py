from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.user import UserUpdate, UserRead
from app.deps import get_current_user

router = APIRouter(prefix="/users", tags=["users"])


@router.put("/me", response_model=UserRead)
async def update_my_profile(
    payload: UserUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """تکمیل یا ویرایش پروفایل کاربر جاری (نام، آدرس، تلفن) - پیش‌نیاز تایید نهایی سفارش."""
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(current_user, field, value)

    await db.commit()
    await db.refresh(current_user)
    return current_user
