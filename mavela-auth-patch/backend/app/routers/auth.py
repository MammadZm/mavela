import hashlib
import hmac
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models.user import User
from app.models.otp_challenge import OTPChallenge
from app.schemas.user import UserRead
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse, OTPRequest, OTPVerifyRequest, OTPRequestResponse
from app.security import hash_password, verify_password, create_access_token, create_refresh_token
from app.deps import get_current_user
from app.services.sms_service import send_login_otp

router = APIRouter(prefix="/auth", tags=["auth"])


def normalize_phone(value: str) -> str:
    digits = re.sub(r"\D", "", value)
    if digits.startswith("0098"):
        digits = digits[4:]
    elif digits.startswith("98") and len(digits) >= 12:
        digits = digits[2:]
    if len(digits) == 10 and digits.startswith("9"):
        digits = "0" + digits
    if not re.fullmatch(r"09\d{9}", digits):
        raise HTTPException(status_code=422, detail="شماره موبایل معتبر نیست")
    return digits


def issue_tokens(user: User) -> TokenResponse:
    return TokenResponse(
        access_token=create_access_token(str(user.id), user.role.value),
        refresh_token=create_refresh_token(str(user.id)),
    )


def otp_digest(phone: str, code: str) -> str:
    key = settings.JWT_SECRET_KEY.encode("utf-8")
    return hmac.new(key, f"{phone}:{code}".encode("utf-8"), hashlib.sha256).hexdigest()


@router.post("/register", response_model=UserRead, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)):
    phone = normalize_phone(payload.phone_number)
    existing = await db.execute(select(User.id).where(User.phone_number == phone))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="این شماره موبایل قبلاً ثبت شده است")
    user = User(
        full_name=payload.full_name.strip(),
        phone_number=phone,
        address=payload.address,
        province=payload.province,
        city=payload.city,
        postal_code=payload.postal_code,
        hashed_password=hash_password(payload.password),
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    if payload.phone_number:
        phone = normalize_phone(payload.phone_number)
        result = await db.execute(select(User).where(User.phone_number == phone))
    else:
        result = await db.execute(select(User).where(User.email == str(payload.email).lower()))
    user = result.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="شماره موبایل/ایمیل یا رمز عبور اشتباه است")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="حساب کاربری غیرفعال است")
    return issue_tokens(user)


@router.post("/otp/request", response_model=OTPRequestResponse)
async def request_otp(payload: OTPRequest, db: AsyncSession = Depends(get_db)):
    phone = normalize_phone(payload.phone_number)
    now = datetime.now(timezone.utc)
    user_result = await db.execute(select(User).where(User.phone_number == phone, User.is_active.is_(True)))
    user = user_result.scalar_one_or_none()
    if user is None:
        # Prevent account enumeration: same response as for a registered number.
        return OTPRequestResponse(message="اگر حساب فعالی با این شماره وجود داشته باشد، کد ارسال می‌شود.")

    recent_result = await db.execute(
        select(func.count(OTPChallenge.id)).where(
            OTPChallenge.phone_number == phone,
            OTPChallenge.created_at >= now - timedelta(minutes=15),
        )
    )
    if int(recent_result.scalar_one() or 0) >= 3:
        raise HTTPException(status_code=429, detail="تعداد درخواست کد زیاد است؛ ۱۵ دقیقه دیگر تلاش کنید")

    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge = OTPChallenge(
        phone_number=phone,
        code_hash=otp_digest(phone, code),
        purpose="login",
        expires_at=now + timedelta(minutes=5),
        attempts=0,
    )
    db.add(challenge)
    await db.commit()

    try:
        await send_login_otp(phone, code)
    except Exception as exc:
        challenge.consumed_at = datetime.now(timezone.utc)
        await db.commit()
        raise HTTPException(status_code=503, detail="ارسال کد پیامکی هنوز پیکربندی نشده است") from exc

    return OTPRequestResponse(message="کد ورود ارسال شد و تا ۵ دقیقه معتبر است.")


@router.post("/otp/verify", response_model=TokenResponse)
async def verify_otp(payload: OTPVerifyRequest, db: AsyncSession = Depends(get_db)):
    phone = normalize_phone(payload.phone_number)
    now = datetime.now(timezone.utc)
    result = await db.execute(
        select(OTPChallenge)
        .where(OTPChallenge.phone_number == phone, OTPChallenge.purpose == "login", OTPChallenge.consumed_at.is_(None))
        .order_by(OTPChallenge.created_at.desc())
        .limit(1)
        .with_for_update()
    )
    challenge = result.scalar_one_or_none()
    if challenge is None or challenge.expires_at <= now or challenge.attempts >= 5:
        raise HTTPException(status_code=400, detail="کد معتبر نیست یا منقضی شده است")
    challenge.attempts += 1
    if not hmac.compare_digest(challenge.code_hash, otp_digest(phone, payload.code)):
        await db.commit()
        raise HTTPException(status_code=400, detail="کد واردشده صحیح نیست")
    challenge.consumed_at = now
    user_result = await db.execute(select(User).where(User.phone_number == phone, User.is_active.is_(True)))
    user = user_result.scalar_one_or_none()
    if user is None:
        await db.commit()
        raise HTTPException(status_code=401, detail="حساب کاربری فعال یافت نشد")
    user.phone_verified_at = now
    await db.commit()
    return issue_tokens(user)


@router.get("/me", response_model=UserRead)
async def read_me(current_user: User = Depends(get_current_user)):
    return current_user
