from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.models.user import User
from app.schemas.user import UserUpdate, UserRead
from app.deps import get_current_user
from app.routers.auth import normalize_phone

router = APIRouter(prefix="/users", tags=["users"])

@router.put("/me", response_model=UserRead)
async def update_my_profile(payload: UserUpdate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    data = payload.model_dump(exclude_unset=True)
    if "phone_number" in data and data["phone_number"]:
        phone = normalize_phone(data["phone_number"])
        result = await db.execute(select(User.id).where(User.phone_number == phone, User.id != current_user.id))
        if result.scalar_one_or_none():
            raise HTTPException(status_code=409, detail="این شماره موبایل متعلق به حساب دیگری است")
        data["phone_number"] = phone
        current_user.phone_verified_at = None
    for field, value in data.items():
        setattr(current_user, field, value)
    await db.commit()
    await db.refresh(current_user)
    return current_user
