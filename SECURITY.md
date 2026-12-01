# یادداشت‌های امنیتی

## برطرف‌شده
- `POST /payments/online/verify` فقط با توکن معتبر و فقط برای مالک سفارش کار می‌کند.
- درگاه Sandbox در `ENVIRONMENT=production` غیرفعال است (خطای 503). قبل از فروش واقعی باید درگاه واقعی در `get_payment_gateway()` پیاده شود.
- CORS: متدها و هدرها محدود است، `allow_credentials=False`، و در production فقط مبدأهای https پذیرفته می‌شود.
- در production اگر `JWT_SECRET_KEY` کوتاه‌تر از ۳۲ نویسه یا نمونه باشد، برنامه بالا نمی‌آید.
- مستندات `/docs` و `/openapi.json` در production خاموش است.

## عمدی
- `GET /payments/card/destinations` عمومی است تا مشتری شمارهٔ کارت مقصد را ببیند. فقط کارت‌های فعال برمی‌گردد.

## باقی‌مانده (پیشنهاد برای مراحل بعد)
- محدودیت نرخ (rate limit) روی `/auth/login` و `/auth/register` (مثلاً در nginx با `limit_req`).
- توکن ادمین در `localStorage` نگه داشته می‌شود؛ در برابر XSS آسیب‌پذیرتر از کوکی HttpOnly است. هدر CSP هم هنوز تنظیم نشده.
- `refresh_token` صادر می‌شود ولی endpoint تمدید وجود ندارد.
- `review` کارت‌به‌کارت وضعیت قبلی رسید را بررسی نمی‌کند (یک رسید دوباره قابل تأیید/رد است) و `receipt_image_url` هر URL دلخواهی را می‌پذیرد.
- بعد از تغییر `JWT_SECRET_KEY` همهٔ نشست‌های فعلی باطل می‌شوند.
