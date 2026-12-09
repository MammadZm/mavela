import hashlib
import hmac
import logging
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models.user import User
from app.models.otp_challenge import OTPChallenge
from app.schemas.user import UserRead
from app.schemas.auth import (
    ChangePasswordRequest, LoginRequest, RegisterRequest, TokenResponse,
    OTPRequest, OTPVerifyRequest, OTPRequestResponse,
)
from app.security import hash_password, verify_password, create_access_token, create_refresh_token
from app.deps import get_current_user
from app.services.sms_service import send_login_otp

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger("mavela.auth")

MAX_FAILED_LOGINS = 8
LOCK_MINUTES = 15
# برای یکسان‌ماندن زمان پاسخ وقتی کاربر وجود ندارد (جلوگیری از timing attack برای کشف حساب)
_DUMMY_HASH = hash_password("timing-equalizer-not-a-real-password")
_LOGIN_FAILED_MESSAGE = (
    "شماره موبایل/ایمیل یا رمز عبور اشتباه است. "
    "در صورت چندبار تلاش ناموفق، حساب برای ۱۵ دقیقه قفل می‌شود."
)


def _register_failure(user: User, now: datetime, where: str, ip: str) -> None:
    user.failed_login_count = (user.failed_login_count or 0) + 1
    if user.failed_login_count >= MAX_FAILED_LOGINS:
        user.locked_until = now + timedelta(minutes=LOCK_MINUTES)
        user.failed_login_count = 0
        logger.warning("account locked after repeated failures user=%s via=%s ip=%s", user.id, where, ip)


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
async def login(payload: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    ip = request.client.host if request.client else "-"
    if payload.phone_number:
        phone = normalize_phone(payload.phone_number)
        result = await db.execute(select(User).where(User.phone_number == phone).with_for_update())
    else:
        result = await db.execute(select(User).where(User.email == str(payload.email).lower()).with_for_update())
    user = result.scalar_one_or_none()
    now = datetime.now(timezone.utc)

    # رمز همیشه بررسی می‌شود (حتی برای کاربر ناموجود یا قفل‌شده) تا زمان پاسخ نشانه‌ای ندهد.
    password_ok = verify_password(payload.password, user.hashed_password if user else _DUMMY_HASH)
    locked = bool(user and user.locked_until and user.locked_until > now)

    if user is None or locked or not password_ok:
        if user is not None and not locked:
            _register_failure(user, now, "password", ip)
            await db.commit()
        logger.info("login failed ip=%s locked=%s", ip, locked)
        # پیام و کد یکسان برای رمز اشتباه، حساب ناموجود و حساب قفل‌شده
        raise HTTPException(status_code=401, detail=_LOGIN_FAILED_MESSAGE)

    if not user.is_active:
        raise HTTPException(status_code=403, detail="حساب کاربری غیرفعال است")

    if user.failed_login_count or user.locked_until:
        user.failed_login_count = 0
        user.locked_until = None
        await db.commit()
    return issue_tokens(user)


@router.post("/change-password", response_model=TokenResponse)
async def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    تغییر رمز توسط خود کاربر. همه‌ی توکن‌های قبلی باطل می‌شوند و یک توکن تازه برمی‌گردد
    تا نشست جاری ادامه پیدا کند. تلاش با رمز فعلی اشتباه مثل ورود ناموفق شمرده می‌شود.
    """
    ip = request.client.host if request.client else "-"
    result = await db.execute(select(User).where(User.id == current_user.id).with_for_update())
    user = result.scalar_one()
    now = datetime.now(timezone.utc)

    if user.locked_until and user.locked_until > now:
        raise HTTPException(status_code=429, detail="تلاش‌های ناموفق زیاد بوده است؛ چند دقیقه بعد دوباره تلاش کنید")

    if not verify_password(payload.current_password, user.hashed_password):
        _register_failure(user, now, "change-password", ip)
        await db.commit()
        raise HTTPException(status_code=400, detail="رمز عبور فعلی اشتباه است")

    if verify_password(payload.new_password, user.hashed_password):
        raise HTTPException(status_code=400, detail="رمز جدید باید با رمز فعلی متفاوت باشد")

    user.hashed_password = hash_password(payload.new_password)
    user.password_changed_at = now
    user.failed_login_count = 0
    user.locked_until = None
    await db.commit()
    logger.info("password changed user=%s ip=%s", user.id, ip)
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
