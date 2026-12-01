"""ساخت یا ارتقای کاربر ادمین.

اجرا (از پوشهٔ backend):
    ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='رمز-قوی' python -m scripts.create_admin

اگر ADMIN_PASSWORD یا --password داده نشود، رمز با پرسش تعاملی (بدون نمایش) گرفته می‌شود.
اگر کاربر از قبل وجود داشته باشد، فقط نقش او admin و فعال می‌شود؛
رمز او فقط با --reset-password تغییر می‌کند.
"""
import argparse
import asyncio
import getpass
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select  # noqa: E402

import app.models  # noqa: E402,F401  (همهٔ مدل‌ها باید قبل از اولین query بارگذاری شوند)
from app.core.enums import UserRole  # noqa: E402
from app.database import AsyncSessionLocal, engine  # noqa: E402
from app.models.user import User  # noqa: E402
from app.security import hash_password  # noqa: E402

MIN_PASSWORD_LENGTH = 8


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="ساخت کاربر ادمین")
    p.add_argument("--email", default=os.getenv("ADMIN_EMAIL"))
    p.add_argument("--password", default=os.getenv("ADMIN_PASSWORD"))
    p.add_argument("--full-name", default=os.getenv("ADMIN_FULL_NAME", "مدیر سیستم"))
    p.add_argument("--reset-password", action="store_true",
                   help="اگر کاربر وجود دارد، رمز او هم تغییر کند")
    return p.parse_args()


async def run(email: str, password: str | None, full_name: str, reset_password: bool) -> int:
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(User).where(User.email == email))
        user = result.scalar_one_or_none()

        if user is None:
            if not password:
                password = getpass.getpass("رمز عبور ادمین: ")
            if len(password) < MIN_PASSWORD_LENGTH:
                print(f"خطا: رمز باید حداقل {MIN_PASSWORD_LENGTH} نویسه باشد.")
                return 1
            db.add(User(
                full_name=full_name,
                email=email,
                hashed_password=hash_password(password),
                role=UserRole.ADMIN,
                is_active=True,
            ))
            await db.commit()
            print(f"ادمین جدید ساخته شد: {email}")
            return 0

        user.role = UserRole.ADMIN
        user.is_active = True
        if reset_password:
            if not password:
                password = getpass.getpass("رمز جدید: ")
            if len(password) < MIN_PASSWORD_LENGTH:
                print(f"خطا: رمز باید حداقل {MIN_PASSWORD_LENGTH} نویسه باشد.")
                return 1
            user.hashed_password = hash_password(password)
        await db.commit()
        print(f"کاربر موجود به ادمین ارتقا یافت: {email}")
        return 0


async def main() -> int:
    args = parse_args()
    if not args.email or "@" not in args.email:
        print("خطا: ایمیل معتبر لازم است (--email یا ADMIN_EMAIL).")
        return 1
    try:
        return await run(args.email.strip().lower(), args.password, args.full_name, args.reset_password)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
